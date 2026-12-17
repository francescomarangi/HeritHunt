import { useMemo, useState } from "react";
import {
  ID_ITINERARIO_DEMO,
  Missione,
  NOME_APP,
  RegoleDiGioco,
  SEED_POI,
  type EventoDiGioco,
  type NomeStatoMissione,
  type PuntoDiInteresse,
  type VoceClassifica,
} from "@herithunt/shared";

interface EsitoQuiz {
  risposta: string;
  corretta: boolean;
  punti: number;
}

const VIEW_W = 320;
const VIEW_H = 320;
const CENTER_LAT = 40.701;
const CENTER_LNG = 17.34;
const METRI_PER_LAT = 111320;
const METRI_PER_LNG = METRI_PER_LAT * Math.cos((CENTER_LAT * Math.PI) / 180);

function toSvgPoint(poi: PuntoDiInteresse): { x: number; y: number } {
  const x = VIEW_W / 2 + (poi.coordinate.lng - CENTER_LNG) * METRI_PER_LNG;
  const y = VIEW_H / 2 - (poi.coordinate.lat - CENTER_LAT) * METRI_PER_LAT;
  return { x, y };
}

const COLORE_STATO: Record<NomeStatoMissione, string> = {
  BLOCCATA: "#64748b",
  DISPONIBILE: "#d97706",
  IN_CORSO: "#2563eb",
  COMPLETATA: "#16a34a",
  SINCRONIZZATA: "#0f766e",
};

const SQUADRA_LOCALE = "Squadra Demo (tu)";

export function App() {
const [missioni] = useState(
  () => new Map(SEED_POI.map((p): [string, Missione] => [p.id, new Missione(p)]))
);	
  const [, setTick] = useState(0);
  const [poiSelezionatoId, setPoiSelezionatoId] = useState(SEED_POI[0].id);
  const [opzioneScelta, setOpzioneScelta] = useState("");
  const [esiti, setEsiti] = useState<Record<string, EsitoQuiz>>({});

  const regole = useMemo(() => new RegoleDiGioco(SEED_POI), []);

  const poiAttivo =
    SEED_POI.find((p) => p.id === poiSelezionatoId) ?? SEED_POI[0];
  const missioneAttiva = missioni.get(poiAttivo.id)!;
  const statoAttivo = missioneAttiva.stato;
  const esitoAttivo = esiti[poiAttivo.id];

  const puntiLocali = Object.values(esiti).reduce((tot, e) => tot + e.punti, 0);

  const classifica: VoceClassifica[] = [
    {
      idSquadra: SQUADRA_LOCALE,
      idItinerario: ID_ITINERARIO_DEMO,
      punti: puntiLocali,
    },
    {
      idSquadra: "Squadra Ospite (esempio)",
      idItinerario: ID_ITINERARIO_DEMO,
      punti: 100,
    },
  ].sort((a, b) => b.punti - a.punti);

  function selezionaPoi(id: string) {
    setPoiSelezionatoId(id);
    setOpzioneScelta("");
  }

  function handleSimulaIngresso() {
    missioneAttiva.entraInGeofence();
    setTick((t) => t + 1);
  }

  function handleAvviaQuiz() {
    missioneAttiva.avviaQuiz();
    setTick((t) => t + 1);
  }

  function handleInviaRisposta() {
    if (!opzioneScelta || missioneAttiva.stato !== "IN_CORSO") return;
    const evento: EventoDiGioco = {
      id: crypto.randomUUID(),
      tipo: "RISPOSTA_QUIZ",
      idGiocatore: "giocatore-demo",
      idSquadra: SQUADRA_LOCALE,
      idItinerario: ID_ITINERARIO_DEMO,
      idPoi: poiAttivo.id,
      timestamp: Date.now(),
      risposta: opzioneScelta,
    };
    const corretta = regole.verificaRisposta(evento);
    const punti = regole.calcolaPunteggio(evento);
    missioneAttiva.inviaRisposta();
    setEsiti((prev) => ({
      ...prev,
      [poiAttivo.id]: { risposta: opzioneScelta, corretta, punti },
    }));
    setOpzioneScelta("");
    setTick((t) => t + 1);
  }

  return (
    <div className="app">
      <header className="header">
        <h1>{NOME_APP}</h1>
        <p className="muted">
          Interfaccia minimale (dati in memoria, punteggi provvisori locali)
        </p>
      </header>

      <main className="grid">
        <section className="card">
          <h2>Mappa (SVG locale, 1 px = 1 m)</h2>
          <svg
            className="mappa"
            viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
            role="img"
            aria-label="Mappa dei punti di interesse"
          >
            {SEED_POI.map((poi) => {
              const { x, y } = toSvgPoint(poi);
              const stato = missioni.get(poi.id)!.stato;
              const colore = COLORE_STATO[stato];
              const selezionato = poi.id === poiAttivo.id;
              const labelSinistra = poi.id === "poi-2";

              return (
                <g
                  key={poi.id}
                  onClick={() => selezionaPoi(poi.id)}
                  style={{ cursor: "pointer" }}
                >
                  <circle
                    cx={x}
                    cy={y}
                    r={poi.raggioMetri}
                    fill={colore}
                    fillOpacity={selezionato ? 0.3 : 0.16}
                    stroke={colore}
                    strokeWidth={selezionato ? 3 : 1.5}
                  />
                  <circle cx={x} cy={y} r={4} fill={colore} />
                  <text
                    x={labelSinistra ? x - poi.raggioMetri - 8 : x + poi.raggioMetri + 8}
                    y={y + 4}
                    textAnchor={labelSinistra ? "end" : "start"}
                    fontSize={12}
                    fontWeight={selezionato ? 700 : 500}
                    fill="#0f172a"
                  >
                    {poi.id} ({poi.raggioMetri} m)
                  </text>
                </g>
              );
            })}
          </svg>

          <div className="poi-list">
            {SEED_POI.map((poi) => {
              const stato = missioni.get(poi.id)!.stato;
              return (
                <button
                  key={poi.id}
                  type="button"
                  className={`poi-btn ${poi.id === poiAttivo.id ? "active" : ""}`}
                  onClick={() => selezionaPoi(poi.id)}
                >
                  <span>{poi.nome}</span>
                  <span
                    className="badge"
                    style={{ background: COLORE_STATO[stato] }}
                  >
                    {stato}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="card">
          <h2>Scheda missione</h2>
          <p>
            <strong>{poiAttivo.nome}</strong>{" "}
            <span
              className="badge"
              style={{ background: COLORE_STATO[statoAttivo] }}
            >
              {statoAttivo}
            </span>
          </p>
          <p className="muted">
            Geofence: raggio {poiAttivo.raggioMetri} m | Lat{" "}
            {poiAttivo.coordinate.lat}, Lng {poiAttivo.coordinate.lng}
          </p>
          <p>{poiAttivo.storia}</p>

          {statoAttivo === "BLOCCATA" && (
            <button
              type="button"
              className="btn"
              onClick={handleSimulaIngresso}
            >
              Simula ingresso geofence (provvisorio)
            </button>
          )}

          {statoAttivo === "DISPONIBILE" && (
            <button type="button" className="btn" onClick={handleAvviaQuiz}>
              Avvia quiz
            </button>
          )}

          {statoAttivo === "IN_CORSO" && (
            <div>
              <p>
                <strong>{poiAttivo.quiz.domanda}</strong>
              </p>
              <div className="quiz-opzioni">
                {poiAttivo.quiz.opzioni.map((opzione) => (
                  <label key={opzione}>
                    <input
                      type="radio"
                      name="quiz-opzione"
                      value={opzione}
                      checked={opzioneScelta === opzione}
                      onChange={() => setOpzioneScelta(opzione)}
                    />{" "}
                    {opzione}
                  </label>
                ))}
              </div>
              <button
                type="button"
                className="btn"
                disabled={!opzioneScelta}
                onClick={handleInviaRisposta}
              >
                Invia risposta
              </button>
            </div>
          )}

          {(statoAttivo === "COMPLETATA" || statoAttivo === "SINCRONIZZATA") &&
            esitoAttivo && (
              <div className="esito">
                <strong>
                  {esitoAttivo.corretta ? "Risposta corretta" : "Risposta errata"}
                </strong>
                <br />
                Risposta data: {esitoAttivo.risposta}
                <br />
                Punti provvisori: +{esitoAttivo.punti}
                <br />
                <span className="muted">
                  Sincronizzazione server non ancora collegata.
                </span>
              </div>
            )}
        </section>

        <section className="card">
          <h2>Classifica provvisoria</h2>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Squadra</th>
                <th>Punti</th>
              </tr>
            </thead>
            <tbody>
              {classifica.map((voce, idx) => (
                <tr key={voce.idSquadra}>
                  <td>{idx + 1}</td>
                  <td>{voce.idSquadra}</td>
                  <td>{voce.punti}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </main>
    </div>
  );
}