# Captura de requerimientos — Sesión 001
## Área: Ventas + Dirección
> **Fecha:** Mayo 2026
> **Entrevistada:** Ailin Eliceche (Asesora de Ventas + Encargada Dirección Argentina)
> **Entrevistadores:** Martín Carrizo (IMB Institute), Valentino Bongiorno
> **Documento:** `docs/discovery/sesion-001-ventas-direccion.md`
> **Estado:** Borrador — pendiente validación

---

## Contexto de la entrevistada

Ailin cumple dos roles simultáneos:
- **Asesora de Ventas** dentro del equipo Comercial 2 (supervisora: Milagros López / Fernando Takahashi)
- **Encargada de Dirección Argentina** en etapa de aprendizaje bajo Eduardo Mena

Esto es relevante arquitectónicamente: un mismo usuario puede tener **permisos de múltiples roles simultáneos** en el sistema. No es un caso borde, es un caso real desde el día 1.

---

## BLOQUE 1 — Ventas

### 1.1 Flujo de trabajo actual (As-Is)

**Herramientas actuales:**
- CRM: **Olympus** (sistema externo)
- Mensajería: **WhatsApp** (grupos por equipo)
- Planilla de programas: **Google Sheets** compartida
- Registro personal de clientes: **Excel personal** de cada asesora
- Planilla de ventas del equipo: **Excel compartido** por equipo

**Flujo de contacto con lead:**

```
Lead cargado en CRM (Olympus)
        ↓
Asesora recibe datos de contacto
        ↓
Intento de llamada
    ↙           ↘
Atiende        No atiende
    ↓               ↓
Sondeo          Mensaje WhatsApp
    ↓               ↓
Calificado      Espera 24hs
                    ↓
              No responde → Último mensaje de cierre
                    ↓
              No calificado en CRM + nota
```

**Estados del lead en Olympus (CRM actual):**

| Estado | Descripción |
|--------|-------------|
| Sin estado | Lead recién asignado |
| Calificado | Lead contactado, recibió información |
| Potencial | Lead interesado, evaluando |
| Promesa | Lead comprometido a comprar |
| Convertido | Venta de contado concretada |
| Cobranza | Venta en cuotas, en seguimiento |
| No calificado | No se pudo contactar o no había interés |
| Perdido | Proceso cerrado sin venta |

**Proceso post-venta:**
1. Se envían 2 imágenes por WhatsApp al cliente: bienvenida + recordatorio de compromiso de pago (si es en cuotas)
2. Se notifica la venta en grupos de WhatsApp del equipo
3. Se carga en Excel personal y Excel del equipo
4. Si es en cuotas: seguimiento de vencimiento y recordatorio previo al cliente

---

### 1.2 Problemas identificados (Pain points)

| # | Problema | Impacto | Área afectada |
|---|---------|---------|---------------|
| P01 | La información de programas (brochures, precios, contenido) **no está centralizada ni actualizada en tiempo real**. Desarrollo la modifica pero tarda en llegar a Ventas | Asesoras venden con información desactualizada → decepciona al cliente | Ventas ↔ Desarrollo |
| P02 | El **formulario de datos post-venta** se construye manualmente copiando y pegando. No hay automatización | Tiempo operativo perdido, errores posibles | Ventas |
| P03 | **Los leads mal cargados** (número incorrecto, sin WhatsApp, sin datos) no tienen un proceso claro de reporte | Se pierde tiempo intentando contactar datos incorrectos | Ventas |
| P04 | **Las notas del CRM** se usan de forma inconsistente entre asesoras. No hay estándar de registro | Pérdida de información, dificultad para supervisar calidad | Ventas / Supervisión |
| P05 | **El seguimiento de cuotas** se hace manualmente en Excel personal. Sin alertas automáticas | Riesgo de olvidar cobros, depende de cada asesora | Ventas / Cobranza |
| P06 | Ventas **no recibe del área de Desarrollo** información estructurada sobre: público objetivo, argumentos clave, limitaciones del programa, posibles objeciones | Asesoras sobreprometene al cliente, generando decepciones post-venta | Ventas ↔ Desarrollo |
| P07 | La **notificación de ventas** se hace por WhatsApp de forma manual. Sin registro centralizado automático | Supervisores dependen de que las asesoras avisen | Ventas / Supervisión |
| P08 | **Tasa de marcaciones baja** en sede Argentina. Se redujo el protocolo de 3 contactos a 1 llamada + 2 mensajes para compensar | Posible pérdida de leads recuperables | Ventas |

---

### 1.3 Requerimientos funcionales detectados — Ventas

**RF-V01 — Ficha de programa centralizada**
- Cada programa/producto debe tener una ficha accesible para Ventas con: descripción, público objetivo, argumentos de venta, limitaciones (qué NO prometer), contenido curricular, precio, modalidad y estado de vigencia.
- La ficha debe ser editable solo por Desarrollo de Producto y visible (solo lectura) para Ventas.
- Debe mostrar fecha de última actualización.

**RF-V02 — Formulario de alta de venta automatizado**
- Al convertir un lead en el sistema, se debe generar automáticamente el formulario/mensaje de bienvenida con los datos del cliente y el programa.
- Debe incluir lógica: si es contado → solo bienvenida. Si es en cuotas → bienvenida + recordatorio de compromiso de pago.

**RF-V03 — Gestión de leads con estados**
- El sistema debe replicar y mejorar los estados del CRM Olympus actual.
- Debe permitir agregar notas estructuradas (no texto libre únicamente) con campos predefinidos según el estado del lead.
- Debe registrar automáticamente fecha y hora de cada cambio de estado.

**RF-V04 — Alertas de seguimiento de cuotas**
- El sistema debe alertar automáticamente a la asesora X días antes del vencimiento de cada cuota.
- Configurable por área o por supervisora.

**RF-V05 — Registro automático de ventas**
- Al cerrar una venta (estado Convertido o Cobranza), el sistema debe registrarla automáticamente en el dashboard del equipo y notificar a la supervisora.
- Eliminar la necesidad de avisar por WhatsApp.

**RF-V06 — Reporte de leads mal cargados**
- Permitir a la asesora marcar un lead como "datos incorrectos" con subtipo (número inválido, sin WhatsApp, sin respuesta a mail).
- Generar reporte periódico para quien carga los leads.

---

### 1.4 Requerimientos no funcionales — Ventas

**RNF-V01:** La información de programas debe estar disponible en menos de 2 segundos. Es consultada durante llamadas con clientes.

**RNF-V02:** Las alertas de cuotas deben llegar antes de las 9am del día de vencimiento como máximo.

**RNF-V03:** El sistema debe poder integrarse o reemplazar a Olympus CRM en el futuro. Diseñar el módulo de leads con ese horizonte.

---

## BLOQUE 2 — Dirección

### 2.1 Visión del sistema desde Dirección

Ailin identificó dos necesidades centrales desde su rol de Encargada:

**Necesidad 1 — Organización y claridad operativa para los colaboradores**
> "Un colaborador llega a su jornada y no sabe por dónde arrancar. En ventas es más sencillo porque el CRM define la tarea. En las otras áreas no pasa eso."

El sistema debe proveer a cada colaborador una vista clara de sus tareas, prioridades y cómo sus acciones contribuyen a los objetivos del área y de la empresa.

**Necesidad 2 — Cultura de datos**
> "Estamos en una era en la que ya está comprobado la importancia de los datos. Y es algo que se está queriendo implementar en la empresa. Pero por falta de recolección y análisis de datos, se está complicando."

El sistema debe ser el punto de recolección de datos operacionales que hoy se pierden o quedan en Excel personales.

---

### 2.2 Requerimientos funcionales detectados — Dirección

**RF-D01 — Dashboard de objetivos y OKRs**
- Dirección debe poder ver el estado de avance de los objetivos de cada área en tiempo real.
- Cada área define sus OKRs. Cada colaborador tiene tareas vinculadas a esos OKRs.
- Dirección ve: % de avance por área, % de contribución por colaborador, tendencia semanal.

**RF-D02 — Sistema de aprobaciones por nivel**
- Dirección no aprueba tareas individuales, aprueba **objetivos y resultados clave**.
- Las aprobaciones de menor impacto (metodología, cantidad de contactos, etc.) las resuelven los supervisores de área sin escalar a dirección.
- El sistema debe clasificar qué tipo de solicitudes requieren aprobación de dirección vs supervisión.
- Ailin prefiere recibir **notificación + ir a hablar con la persona** para decisiones complejas. Para decisiones simples, **aprobación con un botón** en el sistema es suficiente.

**RF-D03 — Visibilidad entre áreas**
- Los colaboradores deben poder ver (de forma resumida) en qué están trabajando otras áreas, para identificar oportunidades de colaboración.
- Nivel de detalle: objetivos y estado general. No tareas individuales de otras áreas.

**RF-D04 — KPIs configurables por área**
- Dirección debe poder definir qué KPIs se miden por área.
- El sistema debe recolectar automáticamente los datos que alimentan esos KPIs desde las operaciones registradas (ventas cerradas, leads contactados, tareas completadas, etc.).
- Frecuencia de reporte: semanal para gestión operativa, mensual para análisis estratégico.

**RF-D05 — Perfil de colaborador con contribución visible**
- Cada colaborador debe tener un perfil que muestre su contribución a los objetivos del área.
- Dirección puede ver este perfil. El colaborador puede ver el suyo propio.

---

### 2.3 Requerimientos no funcionales — Dirección

**RNF-D01:** La frecuencia de actualización de datos para Dirección es **semanal** para operativo y **mensual** para estratégico. No requiere tiempo real para este perfil.

**RNF-D02:** El modelo de roles debe soportar **roles simultáneos** por usuario (Ailin es Asesora de Ventas + Encargada de Dirección al mismo tiempo). Los permisos se acumulan, no se excluyen.

**RNF-D03:** Las aprobaciones deben tener trazabilidad completa: quién aprobó, cuándo, qué aprobó.

---

## BLOQUE 3 — Decisiones de arquitectura disparadas por esta sesión

### ADR-007 — Roles simultáneos por usuario
**Contexto:** Ailin tiene rol de Asesora de Ventas y Encargada de Dirección al mismo tiempo.
**Decisión:** El sistema de roles debe implementarse como **many-to-many entre usuarios y roles**, no como rol único por usuario. Un usuario puede tener N roles activos simultáneamente. Los permisos son la unión de todos sus roles.
**Impacto:** `auth-service` — tabla `user_roles` en lugar de campo `role` en tabla `users`.

### ADR-008 — Clasificación de aprobaciones por impacto
**Contexto:** Dirección no quiere aprobar todo manualmente, pero tampoco delegar todo.
**Decisión:** Implementar un sistema de aprobaciones con **niveles de escalamiento**: Nivel 1 (supervisor aprueba con botón), Nivel 2 (dirección notificada + aprueba en sistema), Nivel 3 (dirección notificada + conversación requerida antes de aprobar).
**Impacto:** `task-service` — entidad `ApprovalRequest` con campo `escalation_level`.

### ADR-009 — Módulo de leads propio vs integración con Olympus
**Contexto:** El CRM actual es Olympus (externo). El sistema debe replicar sus estados y mejorar la experiencia.
**Decisión:** Construir módulo de leads propio en `employee-service` o nuevo `sales-service` con los estados mapeados. Diseñar con interfaz de integración para poder conectar Olympus en fase 2 si se decide no reemplazarlo.
**Impacto:** Nuevo servicio `sales-service` a evaluar. Requiere decisión de equipo.

---

## BLOQUE 4 — Impacto en modelo de datos

### Entidades nuevas detectadas

```
Lead
├── id
├── nombre
├── telefono
├── email
├── estado: ENUM (sin_estado, calificado, potencial, promesa, convertido, cobranza, no_calificado, perdido)
├── asignado_a: FK → User
├── equipo: FK → Team
├── notas: Lead_Note[]
├── programa_interes: FK → Program
├── fecha_proximo_contacto
├── created_at
└── updated_at

Lead_Note
├── id
├── lead_id: FK → Lead
├── tipo: ENUM (llamada, whatsapp, mail, sistema)
├── resultado: ENUM (no_contesta, no_interesado, interesado, venta, datos_incorrectos)
├── texto
├── created_by: FK → User
└── created_at

Sale
├── id
├── lead_id: FK → Lead
├── programa_id: FK → Program
├── modalidad_pago: ENUM (contado, cuotas)
├── monto_total
├── descuento
├── cantidad_cuotas
├── asesora_id: FK → User
├── created_at
└── updated_at

Sale_Installment (cuotas)
├── id
├── sale_id: FK → Sale
├── numero_cuota
├── monto
├── fecha_vencimiento
├── fecha_pago
├── estado: ENUM (pendiente, pagada, vencida)
└── updated_at

Program (ficha de producto)
├── id
├── nombre
├── descripcion
├── publico_objetivo
├── argumentos_venta
├── limitaciones (qué NO prometer)
├── contenido_curricular
├── precio_base
├── modalidad
├── estado: ENUM (activo, pausado, discontinuado)
├── updated_by: FK → User (solo Desarrollo)
├── created_at
└── updated_at

OKR
├── id
├── area_id: FK → Area
├── titulo
├── descripcion
├── fecha_inicio
├── fecha_fin
├── estado: ENUM (draft, activo, completado, cancelado)
├── aprobado_por: FK → User
└── created_at

Key_Result
├── id
├── okr_id: FK → OKR
├── descripcion
├── valor_inicial
├── valor_objetivo
├── valor_actual
├── unidad (%, número, booleano)
└── updated_at

Approval_Request
├── id
├── tipo
├── escalation_level: ENUM (1, 2, 3)
├── referencia_id (polimórfico)
├── referencia_tipo
├── solicitado_por: FK → User
├── aprobado_por: FK → User (nullable)
├── estado: ENUM (pendiente, aprobado, rechazado)
├── created_at
└── resolved_at
```

---

## BLOQUE 5 — Preguntas abiertas para próximas sesiones

| # | Pregunta | Para quién |
|---|---------|------------|
| Q01 | ¿El CRM Olympus tiene API? ¿Se integra o se reemplaza? | Fernando / Hiroshi |
| Q02 | ¿Quién carga los leads en Olympus hoy? ¿Es manual o viene de alguna fuente automática? | Supervisoras comerciales |
| Q03 | ¿Los KPIs de ventas (marcaciones, conversión, etc.) están definidos formalmente o cada supervisor los define? | Dirección / Gerencia |
| Q04 | ¿Bienestar Académico tiene sistema propio para gestionar accesos a alumnos? ¿Se integra? | Bienestar Académico |
| Q05 | ¿Los programas/productos tienen un owner formal en Desarrollo de Producto? | Leonel Mardones |
| Q06 | ¿El sistema debe manejar múltiples sedes o solo Argentina por ahora? | Eduardo Mena |

---

## Resumen ejecutivo

Esta sesión cubrió el flujo completo de ventas de IMB y las necesidades de visibilidad de Dirección. Los hallazgos más críticos son:

1. **El gap entre Desarrollo de Producto y Ventas** es el problema de negocio más urgente. Ventas opera con información desactualizada de los programas, lo que genera promesas incumplibles al cliente.

2. **El sistema de roles debe ser many-to-many** desde el día 1. Hay usuarios con roles simultáneos en producción real.

3. **OKRs y contribución individual** son el core de lo que Dirección necesita ver. No asistencia ni control operativo, sino alineación estratégica.

4. **El CRM actual (Olympus) es reemplazable** o integrable. Requiere decisión técnica en próxima sesión con gerencia comercial.

---

*Próxima sesión recomendada: Supervisoras comerciales (Milagros López, Lucía Lesta, Nicolás Belcastro) para capturar la visión de gestión de equipo y métricas de supervisión.*
