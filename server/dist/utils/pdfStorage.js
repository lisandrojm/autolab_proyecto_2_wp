import fs from "fs/promises";
import path from "path";
import { nombreArchivo } from "../services/nomenclaturaService.js";
import { hoyArgentina } from "./contratoVigencia.js";
/*
  LA FECHA Y EL AÑO DEL NOMBRE (11/12/2026): salían de los primeros dígitos de `Date.now()` en milisegundos,
  así que `{{anio}}` daba «1796» y `{{fecha}}` ocho dígitos sin sentido. Ahora son el día de generación en
  Argentina (YYYYMMDD) y, para `{{anio}}`, el año que mande quien llama (el del período) o el de hoy.
*/
const fechaDeHoy = () => hoyArgentina().replace(/-/g, "");
async function ensureDir(dir) {
    try {
        console.log("[PDF STORAGE] Creating directory:", dir);
        await fs.mkdir(dir, { recursive: true });
        console.log("[PDF STORAGE] Directory created successfully:", dir);
    }
    catch (err) {
        console.error("[PDF STORAGE ERROR] Error creating directory:", dir, err);
        throw err;
    }
}
function isValidObjectId(id) {
    return /^[a-f0-9]{24}$/i.test(id);
}
/**
 * `identidadTag`: bloque `CUIL-...[_DNI-...]` de `buildIdentidadTag()` (employeeDocData.ts), el mismo
 * que llevan los PDF de Firma Digital. Va en el nombre del archivo para poder identificar de quién es
 * el documento sin abrirlo (desde el mail o al listar la carpeta). Si la persona no tiene los datos
 * cargados llega vacío y el nombre queda como antes.
 */
export async function savePdfToStorage(tenantId, userId, orderNumber, pdfBuffer, identidadTag, 
/** Datos extra para el patrón de nomenclatura (proyecto, persona, empleadora). */
datosNombre) {
    try {
        console.log("[PDF STORAGE] Starting PDF save process...");
        console.log("[PDF STORAGE] Tenant ID:", tenantId);
        console.log("[PDF STORAGE] User ID:", userId);
        console.log("[PDF STORAGE] Order Number:", orderNumber);
        console.log("[PDF STORAGE] Buffer size:", pdfBuffer.length, "bytes");
        console.log("[PDF STORAGE] Validating IDs...");
        if (!isValidObjectId(tenantId)) {
            const error = `Invalid tenantId format: ${tenantId}`;
            console.error("[PDF STORAGE ERROR]", error);
            throw new Error(error);
        }
        if (!isValidObjectId(userId)) {
            const error = `Invalid userId format. Length: ${userId.length}, Value: ${userId.substring(0, 50)}...`;
            console.error("[PDF STORAGE ERROR]", error);
            throw new Error(error);
        }
        console.log("[PDF STORAGE] IDs validated successfully");
        const serverRoot = process.cwd();
        console.log("[PDF STORAGE] Server root (process.cwd()):", serverRoot);
        const storageDir = path.join(serverRoot, "storage", tenantId, userId, "orders", "pdfs");
        console.log("[PDF STORAGE] Storage directory path:", storageDir);
        await ensureDir(storageDir);
        const timestamp = Date.now();
        const sanitizedOrderNumber = orderNumber.replace(/[^a-zA-Z0-9-]/g, "_");
        const cuit = (identidadTag || "").replace(/[^a-zA-Z0-9_-]/g, "");
        // El patrón lo define el ABM de Nomenclatura de archivos (Plantillas). Sin configurar, el default
        // reproduce exactamente este nombre: por eso esto se pudo soltar sin migrar ni renombrar nada.
        const filename = `${await nombreArchivo(tenantId, "Pedido", { ...(datosNombre || {}), tipo: "Pedido", numero: sanitizedOrderNumber, cuit, timestamp, fecha: fechaDeHoy() }, 4, { userId })}.pdf`;
        console.log("[PDF STORAGE] Filename:", filename);
        const filePath = path.join(storageDir, filename);
        console.log("[PDF STORAGE] Full file path:", filePath);
        await fs.writeFile(filePath, pdfBuffer);
        console.log("[PDF STORAGE] PDF file written successfully!");
        const fileStats = await fs.stat(filePath);
        console.log("[PDF STORAGE] File size on disk:", fileStats.size, "bytes");
        const publicUrl = `/storage/${tenantId}/${userId}/orders/pdfs/${filename}`;
        console.log("[PDF STORAGE] Public URL:", publicUrl);
        return publicUrl;
    }
    catch (error) {
        console.error("[PDF STORAGE ERROR] Error saving PDF to storage:", error);
        if (error instanceof Error) {
            console.error("[PDF STORAGE ERROR] Error message:", error.message);
            console.error("[PDF STORAGE ERROR] Error stack:", error.stack);
        }
        throw new Error("Failed to save PDF to storage");
    }
}
/** `identidadTag`: ver `savePdfToStorage`. */
export async function savePdfVacationToStorage(tenantId, userId, vacationNumber, pdfBuffer, identidadTag, 
/** Datos extra para el patrón de nomenclatura (proyecto, persona, empleadora). */
datosNombre) {
    try {
        console.log("[PDF STORAGE] Starting vacation PDF save process...");
        console.log("[PDF STORAGE] Tenant ID:", tenantId);
        console.log("[PDF STORAGE] User ID:", userId);
        console.log("[PDF STORAGE] Vacation Number:", vacationNumber);
        console.log("[PDF STORAGE] Buffer size:", pdfBuffer.length, "bytes");
        console.log("[PDF STORAGE] Validating IDs...");
        if (!isValidObjectId(tenantId)) {
            const error = `Invalid tenantId format: ${tenantId}`;
            console.error("[PDF STORAGE ERROR]", error);
            throw new Error(error);
        }
        if (!isValidObjectId(userId)) {
            const error = `Invalid userId format. Length: ${userId.length}, Value: ${userId.substring(0, 50)}...`;
            console.error("[PDF STORAGE ERROR]", error);
            throw new Error(error);
        }
        console.log("[PDF STORAGE] IDs validated successfully");
        const serverRoot = process.cwd();
        console.log("[PDF STORAGE] Server root (process.cwd()):", serverRoot);
        const storageDir = path.join(serverRoot, "storage", tenantId, userId, "vacations", "pdfs");
        console.log("[PDF STORAGE] Storage directory path:", storageDir);
        await ensureDir(storageDir);
        const timestamp = Date.now();
        const sanitizedVacationNumber = vacationNumber.replace(/[^a-zA-Z0-9-]/g, "_");
        const cuit = (identidadTag || "").replace(/[^a-zA-Z0-9_-]/g, "");
        const filename = `${await nombreArchivo(tenantId, "Vacacion", { ...(datosNombre || {}), tipo: "Vacacion", numero: sanitizedVacationNumber, cuit, timestamp, fecha: fechaDeHoy(), anio: datosNombre?.anio || fechaDeHoy().slice(0, 4) }, 4, { userId })}.pdf`;
        console.log("[PDF STORAGE] Filename:", filename);
        const filePath = path.join(storageDir, filename);
        console.log("[PDF STORAGE] Full file path:", filePath);
        await fs.writeFile(filePath, pdfBuffer);
        console.log("[PDF STORAGE] PDF file written successfully!");
        const fileStats = await fs.stat(filePath);
        console.log("[PDF STORAGE] File size on disk:", fileStats.size, "bytes");
        const publicUrl = `/storage/${tenantId}/${userId}/vacations/pdfs/${filename}`;
        console.log("[PDF STORAGE] Public URL:", publicUrl);
        return publicUrl;
    }
    catch (error) {
        console.error("[PDF STORAGE ERROR] Error saving vacation PDF to storage:", error);
        if (error instanceof Error) {
            console.error("[PDF STORAGE ERROR] Error message:", error.message);
            console.error("[PDF STORAGE ERROR] Error stack:", error.stack);
        }
        throw new Error("Failed to save vacation PDF to storage");
    }
}
/** La solicitud de compensatorio (18/12/2026): como la de vacaciones, en su carpeta. `identidadTag`: ver `savePdfToStorage`. */
export async function savePdfCompensatorioToStorage(tenantId, userId, numero, pdfBuffer, identidadTag, datosNombre) {
    if (!isValidObjectId(tenantId) || !isValidObjectId(userId))
        throw new Error("No se pudo guardar el PDF: tenant o persona inválidos");
    const carpeta = path.join(process.cwd(), "storage", tenantId, userId, "compensatorios", "pdfs");
    await ensureDir(carpeta);
    const cuit = (identidadTag || "").replace(/[^a-zA-Z0-9_-]/g, "");
    const archivo = `${await nombreArchivo(tenantId, "Compensatorio", { ...(datosNombre || {}), tipo: "Compensatorio", numero: numero.replace(/[^a-zA-Z0-9-]/g, "_"), cuit, timestamp: Date.now(), fecha: fechaDeHoy(), anio: datosNombre?.anio || fechaDeHoy().slice(0, 4) }, 4, { userId })}.pdf`;
    await fs.writeFile(path.join(carpeta, archivo), pdfBuffer);
    return `/storage/${tenantId}/${userId}/compensatorios/pdfs/${archivo}`;
}
export async function deletePdfFromStorage(pdfUrl) {
    try {
        if (!pdfUrl)
            return;
        const serverRoot = process.cwd();
        const filePath = path.join(serverRoot, pdfUrl);
        console.log("[PDF STORAGE] Deleting PDF file:", filePath);
        await fs.unlink(filePath);
        console.log("[PDF STORAGE] PDF file deleted successfully");
    }
    catch (error) {
        console.error("[PDF STORAGE ERROR] Error deleting PDF from storage:", error);
    }
}
