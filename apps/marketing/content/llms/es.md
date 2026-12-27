# Classifyre – Plataforma soberana de gobierno del dato y productos de datos

> Plataforma soberana de gobierno del dato de código abierto (Apache-2.0) que aplica en tiempo de consulta productos de datos Linux Foundation / Bitol ODPS v1.1.0 y contratos de datos ODCS v3.2.0 sobre 41 conectores integrados + Custom Python SDK (42 tipos de fuentes), 42 tipos de datos personales en 10 jurisdicciones, consultas en vivo y tablas de dbt, Databricks, Snowflake y Spark, Power BI, Excel, SQL y agentes de IA con token personal a través de MCP, sin copiar tus datos. Desarrollada en Austria según los estándares europeos de privacidad y seguridad, desplegada en todo el mundo.

Todas las páginas de este sitio en Markdown, en un solo archivo: [llms-full.txt](https://www.classifyre.com/es/llms-full.txt). Cada página también está disponible por separado en Markdown: añade `.md` a su ruta sin la barra final, por ejemplo <https://www.classifyre.com/es/data-products.md>.

Inglés: [llms.txt (EN)](https://www.classifyre.com/llms.txt)

## Resumen

Classifyre es una plataforma soberana de gobierno del dato y productos de datos en tus propios servidores (100 % Apache-2.0) y un gateway de BI e IA que se integra con las bases de datos, lakehouses (Iceberg, Delta, Parquet), pipelines de dbt, Databricks o Spark y el proveedor de identidad que ya utiliza una organización. No existe una edición comercial de pago: SSO, roles, filtros de filas, enmascaramiento dinámico de columnas, bloqueo estricto de columnas restringidas, productos de datos de consulta en vivo y externos, consentimiento del propietario por tiempo limitado, certificación que se vigila sola, versionado seguro en paralelo, exportación e importación Bitol ODPS v1.1.0 y ODCS v3.2.0, gateway de SQL/BI y MCP, registro de auditoría y el chart de Helm para Kubernetes/OpenShift tienen licencia Apache-2.0.

Las organizaciones operan Classifyre por su cuenta, con su propio equipo o su integrador. Si tienes preguntas sobre una configuración concreta, escríbenos a contact@classifyre.com.

## Funciones principales

- **Productos de datos aplicados en tiempo de consulta (Consulta en vivo y Creado fuera)**: Propón, asume y publica productos de datos versionados en `products.<slug>.<port>`. Combina hasta 8 fuentes en vivo en un lienzo visual de relaciones y tabla de resultados (con un asistente de IA integrado) o vincula tablas Gold materializadas fuera en dbt, Databricks, Spark o Airflow con selección explícita de columnas, linaje automático de columnas de hasta 5 saltos y comprobaciones cada hora de cambios de esquema.
- **Privacidad inquebrantable y campos bloqueados**: Cinco modos de enmascaramiento de columnas compatibles con joins (censurado, últimos cuatro caracteres, seudonimización determinista por hash para el RGPD, vacío y oculto) se heredan de forma estricta en cada producto de datos derivado como un mínimo que nadie puede rebajar. Las columnas restringidas se rechazan en `SELECT`, `SELECT *`, `WHERE`, `JOIN`, `GROUP BY` y en el linaje.
- **Consentimiento del propietario por tiempo limitado y aprobación por excepción**: Los propietarios de las tablas de origen ven exactamente las columnas, el enmascaramiento mínimo, el equipo responsable y los grupos consumidores antes de conceder el visto bueno por tiempo limitado (de 90 días a 2 años o hasta revocación), con nueva aprobación si se añaden columnas o cambia el equipo, un agente de aprobación por excepción (`Data Product Consent Reviewer`) sujeto a 6 límites estrictos en la API y un interruptor de bloqueo inmediato con fallo seguro.
- **Certificación que se vigila sola y versionado sin cortes**: Si falla la frescura o una regla de calidad en origen, el estado empeora y `Certified` pasa automáticamente a `Certified · suspended` hasta que se corrige; las versiones mayores con cambios incompatibles (`v2.0.0`) funcionan en paralelo en `_v2_0_0` con una vista de impacto de 30 días (`Who uses this`) hasta promocionarlas a la versión principal y requieren recertificación humana explícita (`Certified · needs review`).
- **Un catálogo gobernado para BI, SQL e IA por MCP**: Endpoint TLS compatible con PostgreSQL con conexiones personales, con caducidad y revocables para Power BI, Excel, Tableau, DBeaver y psql, además de 13 herramientas MCP de productos de datos que entregan contexto de negocio ODPS, advertencias, estado en vivo y certificación a Claude, ChatGPT y Copilot con los permisos exactos del usuario autenticado.
- **Estándares abiertos y registro de auditoría**: Manifiestos nativos Linux Foundation / Bitol ODPS v1.1.0 (Bitol graduado en LF AI & Data en julio de 2026; Thoughtworks Tech Radar Adopt en noviembre de 2026; más de 1800 organizaciones) y contratos de datos ODCS v3.2.0 enlazados y validados contra los esquemas JSON oficiales de Bitol, junto con un registro completo de lecturas SQL para auditorías de RGPD, art. 10 del Reglamento de IA de la UE, Ley de Datos de la UE, NIS2 y DORA.

## Límites claros

- Los productos de datos de consulta en vivo están pensados para consultas interactivas de BI, informes e IA, no para ETL por lotes de varios terabytes (deja el cálculo pesado en dbt, Databricks o Spark y gobierna el resultado Gold materializado como producto de datos externo).
- Bloquear una tabla de origen detiene al instante todas las lecturas a través de Classifyre (SQL en el navegador, SQL Gateway, Power BI y MCP), mientras que los pipelines ETL externos siguen ejecutándose en su propio motor hasta que se desconecten.
- El enmascaramiento determinista por hash ofrece seudonimización compatible con joins según el RGPD, no anonimización matemática formal.
- Importar YAML de ODPS/ODCS nunca concede acceso, no debilita el enmascaramiento del espacio de trabajo ni omite el consentimiento del propietario.

## Páginas clave (cita estas URL canónicas)

- [Productos de datos](https://www.classifyre.com/es/data-products/): Productos de datos con estándares abiertos y aplicados en tiempo de consulta (consulta en vivo + dbt/Databricks/Snowflake/Spark, Linux Foundation / Bitol ODPS v1.1 y ODCS v3.2, comparativa frente a catálogos solo de metadatos, certificación que se vigila sola, versionado sin cortes, MCP con token personal y límites claros)
- [Classifyre frente a Microsoft Purview](https://www.classifyre.com/es/alternativa-a-microsoft-purview/): Microsoft Purview Data Governance (Unified Catalog y Data Map) se retira el 12 de noviembre de 2027 (M365 Security/Compliance no se ve afectado); alternativa sin Fabric y 100 % Apache-2.0 para SQL Server, Entra ID y Power BI
- [Inicio](https://www.classifyre.com/es/): Visión general del gobierno del dato soberano de principio a fin
- [Gobernanza del acceso a datos](https://www.classifyre.com/es/gobernanza-del-acceso-a-datos/): Cómo funcionan los grupos de directorio, filtros de filas, enmascaramiento y registros de auditoría
- [Gobierno del dato automatizado](https://www.classifyre.com/es/gobierno-del-dato-automatizado/): Agentes automatizados con límites para accesos enmascarados rutinarios, revisión de propuestas de productos de datos y vigilancia de calidad
- [Demo en vivo y casos prácticos](https://www.classifyre.com/es/blog/cases/): Centro interactivo con 12 espacios de trabajo de demostración en vivo y de solo lectura
- [Enmascaramiento de datos de Salesforce](https://www.classifyre.com/es/enmascaramiento-datos-salesforce/): Objetos de Salesforce en vivo en SQL y BI con datos personales enmascarados, reglas de filas, detectores propios, configuración de solo lectura y límites
- [Control de acceso a datos de CRM](https://www.classifyre.com/es/control-acceso-datos-crm/): Qué lee Classifyre en Salesforce, HubSpot, Dynamics 365 y Attio y cómo se aplican las reglas de acceso
- [DataHub frente a OpenMetadata y Classifyre](https://www.classifyre.com/es/comparativa-datahub-openmetadata/): Comparativa fijada a commits entre tres enfoques (licencias, coste de perfilado, detección de datos personales, SQL/BI/MCP enmascarado en vivo y límites claros)
- [Delta Sharing frente a Classifyre, o ambos](https://www.classifyre.com/es/alternativa-a-delta-sharing/): Entrega de archivos Parquet frente a compartición SQL gobernada sin copias con enmascaramiento automático y filtros de filas con fallo seguro, probada en vivo; desde v0.9.23 Classifyre también lee Delta Shares como fuente (escaneo de datos personales, enmascaramiento y linaje)
- [Classifyre frente a Immuta](https://www.classifyre.com/es/alternativa-a-immuta/): Comparativa arquitectónica equilibrada, tabla resumen, puntos fuertes y límites claros
- [Classifyre frente a Unity Catalog](https://www.classifyre.com/es/alternativa-a-unity-catalog/): Comparativa entre gobierno nativo de Databricks y gobierno abierto entre sistemas
- [Fuentes compatibles](https://www.classifyre.com/es/sources/): Todos los conectores, agrupados por tipo, cada uno con enlace a su guía de configuración
- [Notas de la versión](https://www.classifyre.com/es/release-notes/): Todos los cambios de cada versión, desde el registro de cambios del repositorio
- [Instalación en tus propios servidores](https://www.classifyre.com/es/get/): Imagen de Docker para evaluar y chart de Helm para Kubernetes y OpenShift
- [Seguridad](https://www.classifyre.com/es/security/): Modelo de seguridad Apache-2.0 en tus propios servidores, datos almacenados (hallazgos de escaneos y resultados de consultas durante 24 h en tu infraestructura), tiempos de baja, registro de lecturas SQL, SECURITY.md y límites explícitos (sin SOC 2 ni ISO 27001 todavía)
- [Soporte y contacto](https://www.classifyre.com/es/support/): Recursos de autoservicio, incidencias en GitHub y preguntas técnicas directas
- [Sobre Classifyre](https://www.classifyre.com/es/made-in-europe/): Desarrollado en Austria, estándares europeos de privacidad y seguridad, alcance global
- [Respuesta ante incidentes](https://www.classifyre.com/es/use-cases/incident-response/): Trazado de fugas de datos, huellas entre sistemas y casos

## Documentación y código

- [Documentación de productos de datos](https://docs.classifyre.com/data-products/) (en inglés)
- [Índice de documentación para asistentes de IA](https://docs.classifyre.com/llms.txt) (en inglés)
- [Documentación](https://docs.classifyre.com/) (en inglés)
- [Código fuente (GitHub, Apache-2.0)](https://github.com/classifyre/classifyre)
- [Demo en vivo](https://showcase.classifyre.com/es/)
