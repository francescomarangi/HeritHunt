import { RegoleDiGioco, SEED_POI } from "@herithunt/shared";
import {
  AdattatoreClassificaInMemoria,
  AdattatoreRegistroInMemoria,
} from "./adattatori.js";
import { creaServerHttp } from "./server.js";
import { ServizioSync } from "./servizioSync.js";

const porta = Number(process.env.PORT ?? 3000);
const registro = new AdattatoreRegistroInMemoria();
const proiezione = new AdattatoreClassificaInMemoria();
const regole = new RegoleDiGioco(SEED_POI);
const servizio = new ServizioSync(registro, proiezione, regole);

const server = creaServerHttp(servizio);
server.listen(porta, () => {
  console.log(`Server HeritHunt attivo su http://localhost:${porta}`);
});