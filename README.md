# Budget étudiant

Prototype mobile du PFE #PFE27-P-3522. Le budget personnel et les dépenses sont enregistrés dans le navigateur utilisé.

## Lancer le prototype

1. Ouvrir un terminal dans ce dossier, puis exécuter `python -m http.server 8765 --bind 127.0.0.1`.
2. Ouvrir [le prototype local](http://127.0.0.1:8765), puis choisir **Créer mon budget**.
3. Ajouter une dépense pour mettre à jour les repères. Dans **Bilan**, les flèches permettent de consulter les semaines enregistrées.

Le dossier peut être servi tel quel par un hébergement statique HTTPS pour tester depuis un téléphone. L’installation sur l’écran d’accueil et le fonctionnement hors connexion passent par le navigateur, avec HTTPS ou localhost. Le prototype s’ouvre aussi depuis `index.html` directement, selon les réglages de stockage du navigateur.

## Règle de calcul

Le loyer et les charges fixes sont réservés d’abord. Si l’option d’épargne est cochée, l’application réserve aussi 10 % du solde positif après charges, arrondis au centime inférieur.

Sans historique suffisant, les repères de départ sont **181 € pour les courses et 52 € pour les loisirs**, arrondis à partir de l’estimation d’un profil étudiant type, et **116 € pour les autres dépenses**, montant construit en additionnant deux repères distincts de transport et d’études. [FAGE 2026, p. 4–5](https://fage26.ethicweb.fr/wp-content/uploads/2026/09/DP-ICDR-2026_compressed.pdf#page=5) · [OVE 2023, p. 27](https://ove.etudiant.gouv.fr/wp-content/uploads/2024/03/OVE-BROCHURE-REPERES-CDV2023-1-1.pdf#page=27)

L’application combine ces repères (poids 2) et les dépenses des trois derniers mois terminés (poids 3, 2 et 1). Un mois compte à partir de quatre dépenses sur trois dates. Une semaine complète du mois courant compte à partir de trois dépenses sur deux dates. Sa projection mensuelle est limitée à deux fois le repère déjà ajusté et reçoit un poids de 0,5. Les dépenses de la semaine en cours sont déduites des soldes, puis servent à l’ajustement une fois la semaine terminée.

Si les enveloppes calculées dépassent le budget disponible, leurs montants diminuent au prorata. Si elles sont inférieures, l’excédent reste en marge non répartie et compte dans le solde du mois. Les repères du jour et de la semaine utilisent les enveloppes planifiées.

Dans chaque enveloppe, le repère journalier est le solde de la veille divisé par le nombre de jours restants, aujourd’hui compris, moins les dépenses du jour. Le repère hebdomadaire utilise le solde au début de la semaine, au prorata des jours de la semaine compris dans le mois, puis déduit les dépenses de ces jours. La semaine va du lundi au dimanche et s’arrête à la fin du mois. Les repères sont arrondis au centime inférieur par enveloppe avant addition. Un solde négatif signale un dépassement.

Le prototype se base sur les montants renseignés. Le budget se configure à nouveau au début de chaque mois. La carte affichée est un tableau de bord informatif. Chaque dépense est ajoutée, modifiée ou supprimée à la main dans le mois concerné.
