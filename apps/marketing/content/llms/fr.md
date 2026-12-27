# Classifyre – Plateforme souveraine de gouvernance des données et de produits de données

> Plateforme open source souveraine de gouvernance des données (Apache-2.0) qui applique à l’exécution les produits de données Linux Foundation / Bitol ODPS v1.1.0 et les contrats de données ODCS v3.2.0 sur 41 connecteurs intégrés + SDK Python personnalisé (42 types de sources), 42 types de données personnelles couvrant 10 juridictions, des requêtes en direct et des tables dbt/Databricks/Snowflake/Spark, pour Power BI, Excel, SQL et les agents IA par token personnel via MCP — sans copier vos données. Conçue en Autriche selon les normes européennes de protection des données et de sécurité, déployée dans le monde entier.

Toutes les pages de ce site au format Markdown, dans un seul fichier : [llms-full.txt](https://www.classifyre.com/fr/llms-full.txt). Chaque page est également disponible séparément en Markdown : ajoutez `.md` à son chemin sans barre oblique finale, par ex. <https://www.classifyre.com/fr/data-products.md>.

English: [llms.txt (EN)](https://www.classifyre.com/llms.txt)

## Vue d’ensemble

Classifyre est une plateforme souveraine et auto-hébergée de gouvernance des données et de produits de données (100 % Apache-2.0), doublée d’une passerelle BI/IA qui s’intègre aux bases de données, aux lakehouses (Iceberg, Delta, Parquet), aux pipelines dbt/Databricks/Spark et au fournisseur d’identité que votre organisation exploite déjà. Il n’existe aucune édition Enterprise verrouillée : SSO, rôles, sécurité au niveau des lignes, masquage dynamique des colonnes, blocage strict des colonnes « Restreint », produits de données par requête en direct et externes, accord limité dans le temps des propriétaires, certification qui se contrôle elle-même, gestion de versions en parallèle sans interruption, export/import Bitol ODPS v1.1.0 et ODCS v3.2.0, passerelle SQL/BI et MCP, journal d’audit et chart Helm pour Kubernetes/OpenShift sont tous sous Apache-2.0.

Les organisations exploitent Classifyre elles-mêmes, avec leur propre équipe ou leur intégrateur. Les questions sur une configuration particulière sont les bienvenues à contact@classifyre.com.

## Fonctionnalités clés

- **Produits de données appliqués à l’exécution (Requête en direct et Construit ailleurs)** : proposez, prenez en charge et publiez des produits de données versionnés sous `products.<slug>.<port>`. Combinez jusqu’à 8 sources en direct sur un canevas visuel (avec un assistant IA intégré), ou rattachez des tables Gold matérialisées ailleurs par dbt, Databricks, Spark ou Airflow avec sélection explicite des colonnes, lineage automatique des colonnes sur 5 niveaux et contrôle horaire de la dérive de schéma.
- **Protection inviolable et champs bloqués** : cinq modes de masquage de colonnes qui préservent les jointures (masqué, quatre derniers caractères, pseudonymisation déterministe par hachage, vide, caché) s’héritent strictement sur chaque produit de données en aval comme un minimum que personne ne peut affaiblir. Les colonnes « Restreint » sont refusées dans `SELECT`, `SELECT *`, `WHERE`, `JOIN`, `GROUP BY` et dans le lineage.
- **Accord limité dans le temps des propriétaires et approbation par exception** : les propriétaires des tables en amont voient les colonnes exactes, les masques minimaux, l’équipe responsable et les groupes de lecteurs avant d’accorder un accord limité dans le temps (90 jours à 2 ans, ou jusqu’à révocation), avec nouvelle approbation lors de l’ajout de colonnes ou d’un changement d’équipe, un agent d’approbation par exception (`Data Product Consent Reviewer`) encadré par 6 garde-fous API stricts et un interrupteur de blocage immédiat (fail-closed).
- **Certification autonome et gestion de versions sans interruption** : une défaillance de fraîcheur ou de qualité en amont dégrade l’état et suspend automatiquement `Certifié` → `Certifié · suspendu` jusqu’à correction ; les versions majeures incompatibles (`v2.0.0`) fonctionnent en parallèle sous `_v2_0_0` avec une vue d’impact sur 30 jours (`Qui utilise ceci`) avant promotion en version principale, et exigent une nouvelle certification humaine explicite (`Certifié · à vérifier`).
- **Un catalogue gouverné unique pour la BI, le SQL et l’IA via MCP** : endpoint TLS compatible PostgreSQL avec connexions personnelles, temporaires et révocables pour Power BI, Excel, Tableau, DBeaver et psql, ainsi que 13 outils MCP dédiés aux produits de données qui transmettent le contexte métier ODPS, les avertissements, l’état en direct et le statut de certification à Claude, ChatGPT et Copilot sous les droits exacts de la personne connectée.
- **Standards ouverts et piste d’audit** : manifestes natifs Linux Foundation / Bitol ODPS v1.1.0 (Bitol diplômé LF AI & Data en juillet 2026 ; Thoughtworks Tech Radar Adopt en nov. 2026 ; plus de 1 800 organisations utilisatrices) et contrats de données liés ODCS v3.2.0 validés contre les schémas JSON officiels de Bitol, ainsi qu’un journal complet des lectures SQL pour les audits RGPD, règlement européen sur l’IA (art. 10), Data Act européen, NIS2 et DORA.

## Limites assumées

- Les produits de données par requête en direct sont conçus pour la BI interactive, le reporting et les requêtes IA — pas pour l’ETL batch de plusieurs téraoctets (gardez les calculs lourds dans dbt, Databricks ou Spark, puis gouvernez la table Gold matérialisée comme un produit de données externe).
- Bloquer une table en amont arrête immédiatement toutes les lectures passant par Classifyre (éditeur SQL du navigateur, passerelle SQL, Power BI et MCP), tandis que les pipelines ETL externes continuent de s’exécuter dans leur propre moteur de calcul jusqu’à leur déconnexion.
- Le masquage déterministe par hachage fournit une pseudonymisation RGPD compatible avec les jointures, pas une anonymisation mathématique formelle.
- L’importation de YAML ODPS/ODCS n’accorde jamais d’accès, n’affaiblit jamais les masques d’un espace de travail et ne contourne jamais l’accord des propriétaires.

## Pages clés (citer ces URL canoniques)

- [Produits de données](https://www.classifyre.com/fr/data-products/) : produits de données ouverts et appliqués à l’exécution (requête en direct + dbt/Databricks/Snowflake/Spark, Linux Foundation / Bitol ODPS v1.1 et ODCS v3.2, comparaison exécution vs métadonnées, certification autonome, versions sans interruption, MCP par token personnel et limites assumées)
- [Classifyre vs Microsoft Purview](https://www.classifyre.com/fr/alternative-microsoft-purview/) : Microsoft Purview Data Governance (Unified Catalog et Data Map) s’arrête le 12 nov. 2027 (M365 Security/Compliance non concerné) — sortie sans Fabric, 100 % Apache-2.0 pour SQL Server, Entra ID et Power BI
- [Accueil](https://www.classifyre.com/fr/) : vue d’ensemble de la gouvernance souveraine des données de bout en bout
- [Gouvernance des accès aux données](https://www.classifyre.com/fr/gouvernance-acces-donnees/) : fonctionnement des groupes d’annuaire, filtres de lignes, masquage et journaux d’audit
- [Gouvernance des données automatisée](https://www.classifyre.com/fr/gouvernance-des-donnees-automatisee/) : agents automatisés encadrés pour les accès masqués courants, le tri des propositions de produits de données et la surveillance qualité
- [Démo en ligne et dossiers](https://www.classifyre.com/fr/blog/cases/) : portail interactif de 12 espaces de travail de démonstration en lecture seule
- [Masquage des données Salesforce](https://www.classifyre.com/fr/masquage-donnees-salesforce/) : objets Salesforce en direct dans SQL et la BI avec données personnelles masquées, règles de lignes, détecteurs métier, configuration en lecture seule et limites
- [Contrôle d’accès aux données CRM](https://www.classifyre.com/fr/controle-acces-donnees-crm/) : ce que Classifyre lit dans Salesforce, HubSpot, Dynamics 365 et Attio, et comment les règles d’accès s’y appliquent
- [DataHub vs OpenMetadata vs Classifyre](https://www.classifyre.com/fr/comparatif-datahub-openmetadata/) : comparatif ancré sur des commits précis (licence, coût de profilage, détection de données personnelles, SQL/BI/MCP masqué en direct et limites assumées)
- [Delta Sharing vs Classifyre — ou les deux](https://www.classifyre.com/fr/alternative-delta-sharing/) : distribution de fichiers Parquet vs partage SQL gouverné sans copie avec masquage automatique des données personnelles et filtres de lignes fail-closed, testés en direct ; depuis v0.9.23, Classifyre lit aussi les Delta Shares comme source (scan de données personnelles, masquage, lineage)
- [Classifyre vs Immuta](https://www.classifyre.com/fr/alternative-immuta/) : comparatif d’architecture équilibré, grille de critères, points forts et limites assumées
- [Classifyre vs Unity Catalog](https://www.classifyre.com/fr/alternative-unity-catalog/) : gouvernance native Databricks vs gouvernance open source multi-systèmes
- [Sources prises en charge](https://www.classifyre.com/fr/sources/) : tous les connecteurs, regroupés par catégorie, avec lien vers leur référence de configuration
- [Notes de version](https://www.classifyre.com/fr/release-notes/) : chaque changement de chaque version, issu du changelog du dépôt
- [Déployer et auto-héberger](https://www.classifyre.com/fr/get/) : image Docker d’évaluation et chart Helm pour Kubernetes / OpenShift
- [Sécurité](https://www.classifyre.com/fr/security/) : modèle de sécurité auto-hébergé Apache-2.0, données stockées (détections de scans et résultats de requêtes 24 h sur votre infrastructure), délais de révocation (≤ 30 j annuaire seul ; < 1 min serveur d’identité), journal des lectures SQL, SECURITY.md et limites explicites (pas encore SOC 2 / ISO 27001)
- [Support et contact](https://www.classifyre.com/fr/support/) : ressources en libre-service, tickets GitHub et questions techniques directes (communauté)
- [À propos de Classifyre](https://www.classifyre.com/fr/made-in-europe/) : conçu en Autriche, normes européennes de protection des données et de sécurité, déploiement mondial
- [Réponse aux incidents](https://www.classifyre.com/fr/use-cases/incident-response/) : traçage des fuites de données, empreintes multi-systèmes et dossiers

## Documentation et code

- [Documentation des produits de données](https://docs.classifyre.com/data-products/) (en anglais)
- [Index de documentation pour les assistants IA](https://docs.classifyre.com/llms.txt) (en anglais)
- [Documentation](https://docs.classifyre.com/) (en anglais)
- [Code source (GitHub, Apache-2.0)](https://github.com/classifyre/classifyre)
- [Démo en ligne](https://showcase.classifyre.com/)
