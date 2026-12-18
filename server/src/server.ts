import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { ID_ITINERARIO_DEMO, NOME_APP } from "@herithunt/shared";
import type { ServizioSync } from "./servizioSync.js";

const MAX_BODY_BYTES = 1024 * 1024;

class ErroreHttp extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message);
  }
}

function impostaCors(res: ServerResponse): void {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function inviaJson(res: ServerResponse, status: number, payload: unknown): void {
  impostaCors(res);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function leggiBodyJson(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let bytes = 0;
    let terminato = false;

    req.on("data", (chunk: Buffer | string) => {
      if (terminato) return;
      const buf = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
      bytes += buf.length;
      if (bytes > MAX_BODY_BYTES) {
        terminato = true;
        reject(new ErroreHttp(413, "Payload troppo grande (max 1 MB)"));
        req.destroy();
        return;
      }
      chunks.push(buf);
    });

    req.on("end", () => {
      if (terminato) return;
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) {
        reject(new ErroreHttp(400, "Body JSON mancante"));
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new ErroreHttp(400, "JSON non valido"));
      }
    });

    req.on("error", () => {
      if (terminato) return;
      terminato = true;
      reject(new ErroreHttp(400, "Errore nella lettura del body"));
    });
  });
}

export function creaServerHttp(servizio: ServizioSync): Server {
  return createServer((req, res) => {
    void (async () => {
      try {
        const metodo = req.method ?? "GET";
        const url = new URL(req.url ?? "/", "http://localhost");

        if (metodo === "OPTIONS") {
          impostaCors(res);
          res.writeHead(204);
          res.end();
          return;
        }

        if (metodo === "GET" && url.pathname === "/health") {
          inviaJson(res, 200, { status: "ok", app: NOME_APP });
          return;
        }

        if (metodo === "POST" && url.pathname === "/sync") {
          const body = await leggiBodyJson(req);
          const eventi =
            typeof body === "object" && body !== null && "eventi" in body
              ? (body as { eventi: unknown }).eventi
              : null;

          if (!Array.isArray(eventi)) {
            inviaJson(res, 400, {
              errore: "Il campo 'eventi' deve essere un array",
            });
            return;
          }

          const idItinerarioDefault =
            url.searchParams.get("itinerario")?.trim() || ID_ITINERARIO_DEMO;
          const risultato = await servizio.sincronizza(
            eventi,
            Date.now(),
            idItinerarioDefault
          );
          inviaJson(res, 200, risultato);
          return;
        }

        if (metodo === "GET" && url.pathname === "/classifica") {
          const idItinerario =
            url.searchParams.get("itinerario")?.trim() || ID_ITINERARIO_DEMO;
          const classifica = await servizio.getClassifica(idItinerario);
          inviaJson(res, 200, { idItinerario, classifica });
          return;
        }

        if (metodo === "POST" && url.pathname === "/classifica/ricostruisci") {
          const idItinerario =
            url.searchParams.get("itinerario")?.trim() || ID_ITINERARIO_DEMO;
          const classifica =
            await servizio.ricostruisciClassifica(idItinerario);
          inviaJson(res, 200, { idItinerario, classifica });
          return;
        }

        inviaJson(res, 404, { errore: "Rotta non trovata" });
      } catch (err) {
        if (res.headersSent) {
          res.end();
          return;
        }
        if (err instanceof ErroreHttp) {
          inviaJson(res, err.status, { errore: err.message });
          return;
        }
        inviaJson(res, 500, { errore: "Errore interno del server" });
      }
    })();
  });
}