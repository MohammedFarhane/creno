-- Migration 001 : tables métier et techniques de Créno (étape 1).
-- La table des morceaux de documents arrive à l'étape 3, dans sa propre migration.
-- Aucune date par défaut (now()) : l'heure est fournie par le code, qui la lit dans l'horloge de server-kit.
-- Les valeurs fermées (niveaux, statuts...) sont celles de packages/shared/src/domaine.ts.
-- Aucune règle métier ici (places libres, niveau, 24 h, sortie en falaise) : elles vivent dans
-- apps/tools-server/src/rules. La base ne garde que la cohérence des données.

-- Membres et responsable (SPEC.md, « Entrées » et « Comptes et niveaux »).
CREATE TABLE membres (
  id                        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nom                       text NOT NULL CHECK (length(trim(nom)) > 0),
  email                     text NOT NULL CHECK (position('@' IN email) > 1),
  profil                    text NOT NULL CHECK (profil IN ('membre', 'responsable')),
  -- Le responsable n'a pas de niveau : il ne réserve pas.
  niveau                    text CHECK (niveau IN ('debutant', 'intermediaire', 'professionnel')),
  -- Vide tant que le compte n'est pas activé (étape 5).
  mot_de_passe_hache        text,
  jeton_activation_hache    text,
  jeton_activation_expire_a timestamptz,
  -- Blocage après 5 échecs de suite (SPEC.md, « Garde-fous retenus », Connexion).
  echecs_connexion          integer NOT NULL DEFAULT 0 CHECK (echecs_connexion >= 0),
  bloque_jusqu_a            timestamptz,
  CONSTRAINT membres_niveau_selon_profil CHECK ((profil = 'membre') = (niveau IS NOT NULL))
);
-- Une adresse e-mail ne sert qu'à un compte, quelle que soit la casse.
CREATE UNIQUE INDEX membres_email_unique ON membres (lower(email));

-- Lieux : un site et un espace par ligne (SPEC.md, « Lieux de démonstration »).
CREATE TABLE lieux (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  site      text NOT NULL CHECK (length(trim(site)) > 0),
  espace    text NOT NULL CHECK (espace IN ('salle', 'mur_exterieur', 'falaise')),
  latitude  numeric(8, 5) NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude numeric(8, 5) NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  CONSTRAINT lieux_site_espace_unique UNIQUE (site, espace)
);

-- Créneaux : les séances proposées par le responsable.
-- Début et fin en date et heure avec fuseau : les calculs restent justes au changement d'heure.
CREATE TABLE creneaux (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  debut         timestamptz NOT NULL,
  fin           timestamptz NOT NULL,
  type          text NOT NULL CHECK (type IN ('cours', 'libre', 'sortie')),
  titre         text NOT NULL CHECK (length(trim(titre)) > 0),
  lieu_id       bigint NOT NULL REFERENCES lieux (id),
  niveau_requis text NOT NULL CHECK (niveau_requis IN ('debutant', 'intermediaire', 'professionnel')),
  nombre_places integer NOT NULL CHECK (nombre_places > 0),
  statut        text NOT NULL DEFAULT 'ouvert' CHECK (statut IN ('ouvert', 'annule', 'annule_meteo')),
  CONSTRAINT creneaux_fin_apres_debut CHECK (fin > debut)
);
CREATE INDEX creneaux_debut ON creneaux (debut);

-- Réservations : l'inscription d'un membre à un créneau. Jamais supprimées, seul le statut change.
-- reservee_a sert à la règle « réservation prise à moins de 24 h : non annulable ».
CREATE TABLE reservations (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  membre_id  bigint NOT NULL REFERENCES membres (id),
  creneau_id bigint NOT NULL REFERENCES creneaux (id),
  statut     text NOT NULL DEFAULT 'active' CHECK (statut IN ('active', 'annulee', 'annulee_meteo')),
  origine    text NOT NULL CHECK (origine IN ('membre', 'office')),
  reservee_a timestamptz NOT NULL
);
-- Une seule réservation active par membre et par créneau : un double clic n'en crée pas deux.
CREATE UNIQUE INDEX reservations_une_active_par_membre
  ON reservations (membre_id, creneau_id) WHERE statut = 'active';
CREATE INDEX reservations_creneau_actives ON reservations (creneau_id) WHERE statut = 'active';

-- Sessions de connexion. Le cookie n'est pas stocké : seulement son empreinte (SHA-256).
-- La déconnexion remplit fermee_a ; la ligne reste.
CREATE TABLE sessions (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  empreinte       text NOT NULL UNIQUE,
  membre_id       bigint NOT NULL REFERENCES membres (id),
  conversation_id uuid NOT NULL,
  creee_a         timestamptz NOT NULL,
  expire_a        timestamptz NOT NULL,
  fermee_a        timestamptz,
  CONSTRAINT sessions_expire_apres_creation CHECK (expire_a > creee_a)
);

-- Actions d'écriture proposées par le modèle, en attente du clic (SPEC.md, « Validation humaine »).
-- L'identifiant est un UUID tiré au hasard par le code : impossible à deviner depuis le navigateur.
CREATE TABLE actions_en_attente (
  id              uuid PRIMARY KEY,
  membre_id       bigint NOT NULL REFERENCES membres (id),
  conversation_id uuid NOT NULL,
  outil           text NOT NULL,
  parametres      jsonb NOT NULL,
  empreinte       text NOT NULL,
  creee_a         timestamptz NOT NULL,
  expire_a        timestamptz NOT NULL,
  statut          text NOT NULL DEFAULT 'en_attente'
                  CHECK (statut IN ('en_attente', 'confirmee', 'abandonnee', 'remplacee', 'refusee', 'expiree')),
  CONSTRAINT actions_expire_apres_creation CHECK (expire_a > creee_a)
);
-- Une seule action en attente par conversation : une nouvelle proposition remplace la précédente.
CREATE UNIQUE INDEX actions_une_en_attente_par_conversation
  ON actions_en_attente (conversation_id) WHERE statut = 'en_attente';

-- Journal : ajout et lecture seulement (SPEC.md, « Règles de la table journal »).
CREATE TABLE journal (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  horodatage      timestamptz NOT NULL,
  type_evenement  text NOT NULL CHECK (type_evenement IN (
                    'message_recu', 'reponse_bot', 'appel_modele', 'appel_outil',
                    'clic_bouton', 'refus_garde_fou', 'limite_atteinte', 'erreur')),
  conversation_id uuid,
  membre_id       bigint REFERENCES membres (id),
  contenu         jsonb NOT NULL,
  modele          text,
  tokens_entree   integer CHECK (tokens_entree >= 0),
  tokens_sortie   integer CHECK (tokens_sortie >= 0),
  cout_dollars    numeric(12, 6) CHECK (cout_dollars >= 0)
);
-- Relire une conversation dans l'ordre, et compter les messages ou le coût d'une journée.
CREATE INDEX journal_conversation ON journal (conversation_id, horodatage);
CREATE INDEX journal_membre ON journal (membre_id, horodatage);
CREATE INDEX journal_horodatage ON journal (horodatage);
