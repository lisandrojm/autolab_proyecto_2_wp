import mongoose, { Document } from "mongoose";
export interface ITenant extends Document {
    name: string;
    slug: string;
    domain?: string;
    userIds: mongoose.Types.ObjectId[];
    isSystem: boolean;
    company: {
        legalName: string;
        taxId?: string;
        industry?: string;
        address?: {
            street: string;
            city: string;
            state?: string;
            postalCode: string;
            country: string;
        };
        website?: string;
        description?: string;
        logoUrl?: string;
        firmaRRHHUrl?: string;
    };
    contact: {
        firstName: string;
        lastName: string;
        email: string;
        phone?: string;
        position?: string;
        department?: string;
    };
    settings: {
        timezone: string;
        currency: string;
        language: string;
        features: string[];
        /** Cuántos días dura un link de registro generado desde la app móvil (sección Registro). Ver `routes/registroLinks.ts`. */
        registroDiasLinkMovil?: number;
        /** Qué hace cada estrella al calificar (se guarda como sí misma, como otra, o anulada). Ver `compartido/reglasEstrellas.ts`. */
        calificacionesEstrellas?: Record<string, number | null>;
    };
    integrations?: {
        dropbox?: {
            appKey?: string;
            appSecretEnc?: string;
            refreshTokenEnc?: string;
            rootPath?: string;
            accountEmail?: string;
            /**
             * El id de cuenta de Dropbox (dbid:...). NO es decorativo: es lo unico que trae el webhook.
             *
             * La notificacion de Dropbox dice «algo cambio para estas cuentas» y nada mas — ni carpeta ni
             * archivo. Sin este id no hay forma de saber a que tenant escanear, y habria que escanearlos a
             * todos por cada aviso. Se completa al conectar, y para los ya conectados lo rellena solo el
             * primer escaneo que corra (ver `estadoDropboxCronService.ts`), sin pedirle nada a nadie.
             */
            accountId?: string;
            connectedAt?: Date;
            /** Cada cuántos minutos se revisan las carpetas vigiladas por transición automática. Default 20. */
            scanIntervalMinutes?: number;
            /**
             * Primera pasada REAL de la conciliación Outbox ↔ Pendbox/Firmados, hecha a mano con el script después
             * de revisar el modo seco. Hasta que exista, el escaneo de carpetas la corre en seco (ver
             * `services/conciliacionOutboxService.ts`).
             */
            conciliacionOutboxConfirmadaAt?: Date;
        };
        afip?: {
            /** CUIT representada (el CUIT propio del tenant, dado de alta en AFIP como titular del certificado). */
            cuitRepresentada?: string;
            /** Certificado X.509 en formato PEM — no es secreto, se guarda tal cual. */
            certificadoPem?: string;
            /** Clave privada del certificado — cifrada en reposo. */
            clavePrivadaEnc?: string;
            ambiente?: "homologacion" | "produccion";
            connectedAt?: Date;
            /** Resultado de la última autoconsulta de prueba contra Consulta Padrón A13 (no solo el login
             *  WSAA) — ver `verificarServicioPadron` en afipService.ts. "connected" (arriba) no garantiza
             *  que el servicio esté autorizado en AFIP; esto sí lo prueba. */
            servicioPadronOk?: boolean;
            servicioPadronEstado?: "ok" | "no_autorizado" | "error";
            servicioPadronDetalle?: string;
            servicioPadronFaultCode?: string;
            servicioPadronFaultString?: string;
            servicioPadronVerificadoAt?: Date;
        };
        /**
         * Backup automático de la base a Dropbox (ver `services/backupService.ts`).
         *
         * Vive en el tenant y no en una variable de entorno para que se pueda cambiar desde la pantalla
         * —Documentos → DDBB → MongoDB— sin tocar el VPS ni reiniciar el proceso: el scheduler lee esto en
         * cada vuelta.
         */
        backup?: {
            /** Cada cuántas horas se genera una copia. */
            intervaloHoras?: number;
            /** Cuántas copias se conservan; las más viejas se borran al subir una nueva. */
            retener?: number;
            /** Cuándo terminó la última copia. Es lo que decide si toca una nueva, así que sobrevive a un reinicio. */
            ultimoBackupAt?: Date;
            ultimoError?: string;
            /**
             * La base donde quedó el clon de la última copia (`<prefijo>_<fecha>_<hora>`).
             *
             * Se guarda para poder BORRARLA cuando entre la siguiente. La alternativa era enumerar las bases
             * del cluster, y `listDatabases` pide permisos de admin que el usuario de la aplicación no tiene
             * en los tiers compartidos de Atlas: la limpieza fallaría y las copias se acumularían hasta
             * llenar la cuota.
             */
            ultimaBaseCopia?: string;
            /**
             * Cuál de los dos slots (`A`/`B`) tiene la copia buena.
             *
             * La próxima corrida escribe en el OTRO: mientras se llena, este sigue siendo una copia completa.
             * Reemplaza a la lógica vieja de borrar la anterior, que dejaba una ventana sin ninguna copia.
             */
            ultimoSlotOk?: "A" | "B";
        };
        /**
         * Usuario de clave fiscal con el que el SERVIDOR opera Simplificación Registral por su cuenta.
         *
         * ES OTRA COSA QUE `afip` DE ARRIBA. Aquel es un certificado X.509 para webservices (Consulta
         * Padrón A13): no tiene clave fiscal y no puede entrar a ninguna pantalla. Este es un login de
         * persona, porque la obra social de un trabajador NO la publica ningún webservice — solo aparece
         * precompletada en la pantalla de altas, adentro de una sesión con clave fiscal.
         *
         * ⚠ TIENE QUE SER UN USUARIO DELEGADO, NO EL DEL APODERADO.
         *
         * Una clave fiscal no está acotada a esta pantalla: abre presentación de DDJJ, VEP y pagos,
         * facturación electrónica, domicilio fiscal electrónico y el Administrador de Relaciones —que
         * permite delegarle servicios a otros CUIT—. Guardar la del apoderado convierte un servidor
         * comprometido en una identidad tributaria comprometida.
         *
         * Lo correcto, y lo que se asumió al construir esto, es un usuario de AFIP aparte al que se le
         * delegó ÚNICAMENTE «Simplificación Registral» desde Administrador de Relaciones. Así lo peor que
         * puede pasar es que alguien llegue a una pantalla de altas.
         *
         * La app no puede verificar qué servicios tiene delegados ese usuario: eso se controla en AFIP.
         * Por eso está escrito acá, donde lo va a leer quien mantenga esto.
         */
        arcaSimplificacion?: {
            /** CUIT del usuario delegado. No es el de la empleadora: es con el que se inicia sesión. */
            cuitUsuario?: string;
            /** Clave fiscal — cifrada en reposo con `secretCrypto`, igual que el resto de las credenciales. */
            claveEnc?: string;
            /**
             * Sesión de AFIP ya iniciada (`storageState` de Playwright), cifrada.
             *
             * Se guarda para no loguearse en cada corrida. Mientras dura es CASI tan poderosa como la
             * clave: quien la tenga entra sin contraseña. Por eso se cifra igual que la clave y no se
             * guarda en claro ni en un archivo suelto.
             */
            sesionEnc?: string;
            sesionGuardadaAt?: Date;
            /** Último login exitoso, para poder decir desde cuándo no entra. */
            ultimoLoginAt?: Date;
            /** Qué pasó la última vez, para que un fallo no haya que ir a buscarlo a los logs. */
            ultimoError?: string;
            /**
             * PRESENTACIÓN AUTOMÁTICA de las altas de cada día a las 14 h (ver `presentacionAutomatica.ts`).
             * Apagada por defecto: presenta en ARCA sin que nadie apriete nada, así que se prende a mano.
             */
            /** Validar la obra social sola al crear el contrato (cola + barrido). Prendida por defecto; se apaga en Configuración → ARCA → Conexión. */
            validacionAutomaticaObrasSociales?: {
                activa?: boolean;
            };
            /**
             * DESCARGA AUTOMÁTICA DE CONSTANCIAS de alta temprana, una vez por día a la hora configurada
             * (ver `descargaConstanciasAutomatica.ts`). Apagada por defecto. Sólo lee en ARCA.
             */
            descargaConstancias?: {
                /** El BARRIDO diario (lo que quedó pendiente). */
                activa?: boolean;
                /** «Bajar constancias al presentar» (11/11/2026): la descarga encadenada a cada presentación. Sin dato = prendida. */
                alPresentar?: boolean;
                hora?: number;
                minuto?: number;
                ultimoDia?: string;
                ultimaCorrida?: any;
            };
            /**
             * A.R.C.A BAJAS AUTOMÁTICAS (de WeProdu a ARCA; ver `presentacionBajasAutomatica.ts`): el modo
             * (apagada | simular | presentar), quién lo cambió y las últimas corridas. Apagada por defecto.
             */
            presentacionBajas?: {
                modo?: string;
                cambios?: any[];
                corridas?: any[];
            };
            presentacionAutomatica?: {
                activa?: boolean;
                /** A qué hora corre (Argentina), cuántos días de anticipación y si la cola corre además cada N minutos. Ver `horarioAltasAutomaticas.ts`. */
                hora?: number;
                minuto?: number;
                diasAntes?: number;
                modo?: "diaria" | "frecuente";
                cadaMinutos?: number;
                /** "YYYY-MM-DD" del último día que corrió la corrida del día: no se repite en el mismo día. */
                ultimoDia?: string;
                /** Qué hizo la última corrida del día: por empresa, y lo que no se presentó con su motivo. */
                ultimaCorrida?: any;
                /** ISO de la última pasada de la cola (o de la corrida del día, que también la cuenta). */
                ultimaCola?: string;
                /** Qué hizo la última pasada de la cola (modo frecuente). */
                ultimaCorridaCola?: any;
            };
            /**
             * SINCRONIZACIÓN DE RELACIONES LABORALES: una vez por día lee en ARCA los movimientos (altas y
             * bajas) del mes de cada empleadora y actualiza `RelacionLaboralArca` y `AntiguedadArca`
             * (ver `services/arca/sincronizarRelaciones.ts`). Sólo lee; aun así se prende a mano.
             */
            sincronizacionRelaciones?: {
                activa?: boolean;
                /** "HH:MM" en hora argentina. Lejos de las 14:00 de la presentación de altas: comparten la sesión. */
                hora?: string;
                /** Cuántos meses hacia atrás se consultan (el actual incluido). */
                meses?: number;
                ultimoDia?: string;
                ultimaSync?: any;
                /** Reintento de la automática del día cuando falló (ver `sincronizacionRelacionesCronService`). */
                reintento?: {
                    dia?: string;
                    numero?: number;
                    desde?: Date | null;
                };
                /** Los totales de la auditoría ARCA (etapa 5): lo que lee el contador sin recalcular (`services/arca/auditoriaArca.ts`). */
                auditoria?: {
                    el?: Date;
                    totales?: any;
                };
                /** Bajas ARCA (`services/arca/listaBajasArca.ts`): los conteos por situación de ahora, la foto de la última corrida y qué cambió en cada una. */
                bajasArca?: {
                    actual?: {
                        el?: Date;
                        conteos?: any;
                    };
                    corrida?: {
                        el?: Date;
                        conteos?: any;
                        filas?: any[];
                    };
                    movimientos?: any[];
                };
            };
        };
        /**
         * Casilla de correo que recibe las copias de "documento enviado" de Dropbox Sign (se activa en
         * Dropbox Sign → Configuración → Perfil → Notificaciones). Leyéndola se detecta qué contratos ya
         * se enviaron a firmar, para moverlos de "Outbox" a "Pendbox" sin que nadie toque archivos.
         */
        /**
         * AUTOMATIZACIONES DE CONTRATACIÓN (27/11/2026, ver `services/automatizacionesContratacion/`): la
         * generación y envío de documentos (paso 3) y la validación del CUIT en ARCA (paso 2 › Constancia de
         * CUIT), cada una con si está prendida, cada cuántos minutos corre, la última corrida (candado entre
         * procesos), qué hizo y el último error. Apagadas por defecto: se prenden desde su bandeja.
         */
        automatizacionesContratacion?: {
            generacionDocumentos?: {
                activa?: boolean;
                cadaMinutos?: number;
                ultimaCorridaAt?: Date | null;
                ultimaCorrida?: any;
                ultimoError?: string | null;
            };
            validacionCuit?: {
                activa?: boolean;
                cadaMinutos?: number;
                ultimaCorridaAt?: Date | null;
                ultimaCorrida?: any;
                ultimoError?: string | null;
            };
        };
        dropboxSign?: {
            /** Casilla que recibe las notificaciones (ej. framerecursoshumanos@gmail.com). Es también el CC obligatorio de cada envío del bot. */
            email?: string;
            /**
             * EL BOT QUE ENVÍA A LA FIRMA (ver `services/dropboxSignBot/`): un Chromium del servidor que opera
             * app.sign.dropbox.com como una persona (el plan Essentials no incluye la API). Credenciales y
             * sesión cifradas igual que las de ARCA; el throttle existe porque la web corta a los ~55-60
             * envíos por día.
             */
            bot?: {
                loginEmail?: string;
                loginPasswordEnc?: string;
                /** `storageState` de Playwright, cifrado. */
                sesionEnc?: string;
                sesionGuardadaAt?: Date;
                envio?: {
                    activo?: boolean;
                    tamanoTanda?: number;
                    intervaloHoras?: number;
                    topeDiario?: number;
                    enfriamientoHoras?: number;
                    horaDesde?: number;
                    horaHasta?: number;
                };
                /** Enviados en el día (fecha AR, YYYY-MM-DD). */
                contadorDia?: {
                    fecha?: string;
                    enviados?: number;
                };
                /** Hasta cuándo no se reintenta después del freno antiabuso de Dropbox Sign. */
                enfriadoHasta?: Date | null;
                ultimoLoginAt?: Date | null;
                /** Cuándo una «Limpiar borradores» confirmada borró sin cortarse: desde ahí las corridas descartan solas sus borradores. */
                limpiezaBorradoresVerificadaAt?: Date | null;
                /** Cuándo arrancó la última corrida (es el candado entre procesos del scheduler). */
                ultimaCorridaAt?: Date | null;
                ultimoError?: string | null;
                /** Resumen de la última tanda. */
                ultimaCorrida?: any;
                /** Las reglas de colocación de la firma editadas por el tenant (ver `compartido/reglasColocacionFirma.ts`). Sin esto rige el catálogo. */
                reglasColocacion?: any[];
                reglasColocacionAt?: Date | null;
                /** Cuándo cambiaron las reglas por última vez (también al volver al catálogo): una verificación anterior queda desactualizada. */
                reglasCambiadasAt?: Date | null;
                ordenManual?: boolean;
                /** Última vez que el bot abrió Dropbox Sign: si llegó al listado y cómo, o por qué no (ver `navegador.ts`). */
                conexion?: {
                    estado: "ok" | "caida";
                    probadaAt: Date;
                    via: string;
                    pantalla: string;
                    detalle: string;
                } | null;
            };
            imapHost?: string;
            imapPort?: number;
            imapSecure?: boolean;
            /** Usuario IMAP: suele ser el mismo email, pero algunos proveedores usan otro. */
            imapUser?: string;
            /** Contraseña IMAP — cifrada en reposo, igual que el resto de las credenciales. */
            imapPasswordEnc?: string;
            /** Mientras esté en false no se lee la casilla ni se mueve ningún archivo. */
            enabled?: boolean;
            configuredAt?: Date;
            /** Última lectura de la casilla y su resultado, para poder diagnosticar desde la UI. */
            lastCheckAt?: Date;
            lastCheckOk?: boolean;
            lastCheckDetalle?: string;
            /** Última «Probar conexión» de la casilla (sólo conecta y cuenta avisos). */
            conexionAt?: Date | null;
            conexionOk?: boolean | null;
            conexionDetalle?: string;
            /** Rescatar del adjunto del email los firmados que la integración de Dropbox no depositó (default true). */
            rescatarFirmados?: boolean;
            ultimoRescate?: {
                at?: Date;
                archivos?: number;
            } | null;
            /**
             * Historial de lecturas, de la más reciente a la más vieja. Solo se guardan las corridas que
             * encontraron algo o que fallaron: el job corre cada 5 minutos y la mayoría no tiene nada que
             * informar. Se conservan las últimas 50.
             */
            lastCheckHistorial?: {
                at: Date;
                ok: boolean;
                detalle?: string;
                logs?: {
                    resultado: "archivado" | "duplicado" | "sin-archivo" | "ignorado" | "error";
                    asunto?: string;
                    archivo?: string;
                    cuit?: string;
                    documento?: string;
                    detalle?: string;
                }[];
            }[];
        };
    };
    subscription: {
        plan: "free" | "basic" | "pro" | "enterprise";
        status: "active" | "suspended" | "cancelled";
        expiresAt?: Date;
    };
    usage: {
        users: {
            current: number;
            limit: number;
        };
        clients: {
            current: number;
            limit: number;
        };
        storage: {
            usedMB: number;
            limitMB: number;
        };
        apiCalls: {
            current: number;
            limit: number;
            resetDate: Date;
        };
        lastUpdated: Date;
    };
    billing: {
        currentPeriod: {
            startDate: Date;
            endDate: Date;
            amount: number;
            currency: string;
        };
        paymentMethod?: {
            type: "card" | "bank" | "paypal";
            last4?: string;
            expiryDate?: string;
        };
        invoices: {
            id: string;
            date: Date;
            amount: number;
            status: "paid" | "pending" | "overdue" | "cancelled";
            downloadUrl?: string;
        }[];
        nextBillingDate?: Date;
        autoRenew: boolean;
    };
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
}
export declare const Tenant: mongoose.Model<ITenant, {}, {}, {}, mongoose.Document<unknown, {}, ITenant, {}, {}> & ITenant & Required<{
    _id: mongoose.Types.ObjectId;
}> & {
    __v: number;
}, any>;
