import type { PuntoDiInteresse } from "./modelli.js";

export const ID_ITINERARIO_DEMO = "itinerario-demo";

// Dati e coordinate di esempio (placeholder) da sostituire con i PoI reali.
// Distanze approssimate: poi-1 <-> poi-2 ~222 m; poi-2 <-> poi-3 ~40 m (test S3).
export const SEED_POI: PuntoDiInteresse[] = [
  {
    id: "poi-1",
    idItinerario: ID_ITINERARIO_DEMO,
    nome: "Tappa 1 - Porta d'Ingresso (esempio)",
    coordinate: { lat: 40.702, lng: 17.34 },
    raggioMetri: 25,
    storia: "Testo di esempio della prima tappa storica del percorso.",
    quiz: {
      domanda: "Domanda di esempio 1: quale valore identifica la prima tappa?",
      opzioni: ["Tappa 1", "Tappa 2", "Tappa 3"],
      rispostaCorretta: "Tappa 1",
      punti: 100,
    },
  },
  {
    id: "poi-2",
    idItinerario: ID_ITINERARIO_DEMO,
    nome: "Tappa 2 - Piazza Centrale (esempio)",
    coordinate: { lat: 40.7, lng: 17.34 },
    raggioMetri: 20,
    storia: "Testo di esempio della seconda tappa, a circa 40 m dalla terza.",
    quiz: {
      domanda: "Domanda di esempio 2: raggio minimo della geofence secondo RNF-02?",
      opzioni: ["5 m", "10 m", "20 m"],
      rispostaCorretta: "20 m",
      punti: 100,
    },
  },
  {
    id: "poi-3",
    idItinerario: ID_ITINERARIO_DEMO,
    nome: "Tappa 3 - Vicolo Storico (esempio)",
    coordinate: { lat: 40.70036, lng: 17.34 },
    raggioMetri: 20,
    storia: "Testo di esempio della terza tappa, vicina alla seconda per il test S3.",
    quiz: {
      domanda: "Domanda di esempio 3: quante letture consecutive confermano lo sblocco in avvicinamento?",
      opzioni: ["1", "3", "10"],
      rispostaCorretta: "3",
      punti: 100,
    },
  },
];