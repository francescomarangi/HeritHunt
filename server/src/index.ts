import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ID_ITINERARIO_DEMO, RegoleDiGioco, SEED_POI } from "@herithunt/shared";
import {
  AdattatoreClassificaInMemoria,
  AdattatoreRegistroInMemoria,
} from "./adattatori.js";
import {
  AdattatoreClassificaFile,
  AdattatoreRegistroFile,
} from "./adattatoriFile.js";
import type {
  IPortaProiezioneClassifica,
  IPortaRegistroEventi,
} from "./porte.js";
import { creaServerHttp } from "./server.js";
import { ServizioSync } from "./servizioSync.js";

const porta = Number(process.env.PORT ?? 3000);
const modalitaStorage = (process.env.STORAGE_MODE ?? "file").toLowerCase();

let registro: IPortaRegistroEventi;
let proiezione: IPortaProiezioneClassifica;

if (modalitaStorage === "memoria") {
  registro = new AdattatoreRegistroInMemoria();
  proiezione = new AdattatoreClassificaInMemoria();
} else {
  const dirServer = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const dirDati = resolve(dirServer, "data");
  registro = new AdattatoreRegistroFile(resolve(dirDati, "eventi.json"));
  proiezione = new AdattatoreClassificaFile(
    resolve(dirDati, "classifica.json")
  );
}

const regole = new RegoleDiGioco(SEED_POI);
const servizio = new ServizioSync(registro, proiezione, regole);
const server = creaServerHttp(servizio);

async function avvia(): Promise<void> {
  const eventiDemo = await registro.getEventi(ID_ITINERARIO_DEMO);
  const classificaDemo = await proiezione.getClassifica(ID_ITINERARIO_DEMO);
  if (eventiDemo.length > 0 && classificaDemo.length === 0) {
    await servizio.ricostruisciClassifica(ID_ITINERARIO_DEMO);
    console.log(`Proiezione ricostruita per ${ID_ITINERARIO_DEMO}`);
  }

  server.listen(porta, () => {
    console.log(
      `Server HeritHunt attivo su http://localhost:${porta} (storage: ${modalitaStorage})`
    );
  });
}

avvia().catch((err) => {
  console.error("Errore avvio server:", err);
  process.exit(1);
});