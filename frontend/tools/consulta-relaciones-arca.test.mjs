/**
 *   node --test tools/consulta-relaciones-arca.test.mjs
 *
 * La parte pura del motor de Consultas (qué devolvió ARCA, cómo se escribe el período, qué páginas
 * ofrece el paginador) y la garantía de que el motor NO toca los botones que presentan altas.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { consultarMovimientosDelMes, filasDelTxt, indiceDeSiguiente, indiceDeVentanaSiguiente, paginasDelPaginador, paginasDelPaginadorDeTexto, resultadoDeConsulta, textoPeriodo } from "./consulta-relaciones-arca.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));

describe("qué devolvió ARCA después de «Continuar»", () => {
  it("«No se encontraron datos» es cero movimientos, no un error", () => {
    assert.equal(resultadoDeConsulta({ accion: "./ErrorPage.aspx", texto: "No se encontraron datos para la busqueda" }), "sin_datos");
  });
  it("la sesión caída se reconoce por el texto o por FinSession", () => {
    assert.equal(resultadoDeConsulta({ texto: "Su sesión ha finalizado" }), "sin_sesion");
    assert.equal(resultadoDeConsulta({ url: "https://x/app/FinSession.aspx" }), "sin_sesion");
  });
  it("hay listado si está el link al TXT o si hay CUIL en pantalla", () => {
    assert.equal(resultadoDeConsulta({ hrefs: ["ArchivoConsultaRel.aspx"] }), "listado");
    assert.equal(resultadoDeConsulta({ cuils: 3 }), "listado");
  });
  it("ErrorPage sin el texto de «sin datos» es un error de ARCA", () => {
    assert.equal(resultadoDeConsulta({ url: "https://x/app/ErrorPage.aspx", texto: "Ha ocurrido un error" }), "error_arca");
  });
  it("cualquier otra cosa es desconocida", () => assert.equal(resultadoDeConsulta({ texto: "Bienvenido" }), "desconocido"));
});

/*
  LA SESIÓN CAÍDA AL PASAR POR REGISTRAR NUEVAS ALTAS (06/12/2026): sale «sin_sesion» —así la sincronización reabre la
  sesión y reintenta— y sin esperar los 25 s. Una página falsa que contesta como ARCA con la sesión cerrada.
*/
describe("la sesión que ARCA cierra antes de Consultas", () => {
  const pagina = (pantalla) => {
    const vistas = [];
    return {
      vistas,
      url: () => "https://serviciosjava2.afip.gob.ar/MiSimplificacion/app/login/IndexContribuyente.aspx",
      goto: async (u) => void vistas.push(u),
      evaluate: async () => pantalla,
    };
  };
  it("FinSession al abrir Registrar Nuevas Altas → sin_sesion, sin ir a Consultas", async () => {
    const p = pagina({ accion: "./FinSession.aspx", ids: [], texto: "" });
    const desde = Date.now();
    const r = await consultarMovimientosDelMes({ page: p, mes: "2026-12" });
    assert.deepEqual(r, { resultado: "sin_sesion" });
    assert.ok(Date.now() - desde < 5_000, "no espera los 25 s");
    assert.equal(p.vistas.length, 1);
    assert.match(p.vistas[0], /RelacionLaboral\/Altas\.aspx$/);
  });
  it("«Su sesión ha finalizado» en el texto también", async () => {
    const r = await consultarMovimientosDelMes({ page: pagina({ accion: "", ids: [], texto: "Su sesión ha finalizado" }), mes: "2026-12" });
    assert.deepEqual(r, { resultado: "sin_sesion" });
  });
});

describe("el período", () => {
  it("MM/AAAA si el campo admite 7, MMAAAA si admite 6", () => {
    assert.equal(textoPeriodo("2026-10", "7"), "10/2026");
    assert.equal(textoPeriodo("2026-10", null), "10/2026");
    assert.equal(textoPeriodo("2026-10", "6"), "102026");
  });
  it("un mes mal escrito tira", () => assert.throws(() => textoPeriodo("10/2026", null)));
});

describe("el paginador", () => {
  it("saca los números de los Page$N, sin repetir y ordenados", () => {
    const hrefs = ["javascript:__doPostBack('ctl00$ContentPlaceHolder1$gv','Page$3')", "javascript:__doPostBack('ctl00$ContentPlaceHolder1$gv','Page$2')", "javascript:__doPostBack('ctl00$ContentPlaceHolder1$gv','Page$3')", "Consulta.aspx"];
    assert.deepEqual(paginasDelPaginador(hrefs), [2, 3]);
  });
  it("sin paginador, nada", () => assert.deepEqual(paginasDelPaginador(["Consulta.aspx", ""]), []));
  it("«Siguiente» se reconoce por Page$Next o por lo que dice, y no si está deshabilitado", () => {
    assert.equal(indiceDeSiguiente([{ texto: "Volver" }, { href: "javascript:__doPostBack('gv','Page$Next')", texto: "" }]), 1);
    assert.equal(indiceDeSiguiente([{ texto: "Volver" }, { value: "Siguiente" }]), 1);
    assert.equal(indiceDeSiguiente([{ texto: " > " }]), 0);
    assert.equal(indiceDeSiguiente([{ texto: "»", disabled: true }, { texto: "Imprimir" }]), -1);
    assert.equal(indiceDeSiguiente([{ texto: "Siguiente paso" }]), -1);
  });
  it("cuenta las filas de un TXT por el CUIL del principio", () => {
    assert.equal(filasDelTxt(Buffer.from("CUIL  APELLIDO\r\n20111111111 A\r\n27222222222 B\r\n", "latin1")), 2);
  });
});

describe("el motor sólo lee", () => {
  it("no nombra los botones que presentan altas ni los de carga masiva", () => {
    const fuente = readFileSync(resolve(AQUI, "consulta-relaciones-arca.mjs"), "utf8");
    for (const prohibido of ["Button_envio", "btnAceptar", "aceptarGrilla", "enviarNovedad", "rel_new", "btnArchivoAltas"]) {
      assert.ok(!fuente.includes(prohibido), `el motor de Consultas no debería mencionar «${prohibido}»`);
    }
  });
});

describe("el paginador propio de ARCA («Paginas: [-1] 1 2», 04/11/2026)", () => {
  it("los números son las páginas; «[-1]» no es una página", () => {
    assert.deepEqual(paginasDelPaginadorDeTexto(["[-1]", "1", "2"]), [1, 2]);
    assert.deepEqual(paginasDelPaginadorDeTexto([" 3 ", "2", "Volver"]), [2, 3]);
  });
  it("«[+1]» o «...» corren la ventana hacia adelante; «[-1]» no", () => {
    assert.equal(indiceDeVentanaSiguiente(["[-1]", "1", "2", "[+1]"]), 3);
    assert.equal(indiceDeVentanaSiguiente(["1", "2", "..."]), 2);
    assert.equal(indiceDeVentanaSiguiente(["[-1]", "1", "2"]), -1);
  });
});
