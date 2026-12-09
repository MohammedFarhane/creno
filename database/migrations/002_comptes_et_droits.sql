-- Migration 002 : les deux comptes de l'application et leurs droits.
-- Aucun des deux ne peut supprimer, vider ou modifier la structure d'une table.
-- Les mots de passe ne sont pas écrits ici : le programme de migration les lit dans .env
-- et les applique à chaque démarrage (apps/tools-server/src/migrate.ts).
-- SPEC.md, « Garde-fous retenus », Deux comptes PostgreSQL.

-- Création des comptes, seulement s'ils n'existent pas encore (ils sont communs à toutes les bases du serveur).
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'creno_back') THEN
    CREATE ROLE creno_back LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'creno_tools') THEN
    CREATE ROLE creno_tools LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
END
$$;

-- Seuls ces deux comptes (et l'administrateur) peuvent se connecter à cette base.
DO $$
BEGIN
  EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC', current_database());
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO creno_back, creno_tools', current_database());
END
$$;

-- Personne d'autre que l'administrateur ne crée d'objet dans le schéma.
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO creno_back, creno_tools;

-- Compte du back : membres, sessions, actions en attente. Aucun accès aux lieux, créneaux et réservations.
GRANT SELECT, INSERT, UPDATE ON membres, sessions, actions_en_attente TO creno_back;

-- Compte du serveur d'outils : la seule porte vers les créneaux et les réservations.
GRANT SELECT, INSERT, UPDATE ON creneaux, reservations TO creno_tools;
GRANT SELECT ON lieux TO creno_tools;
-- Dans la table des membres : jamais le mot de passe ni le jeton d'activation.
GRANT SELECT (id, nom, email, profil, niveau) ON membres TO creno_tools;

-- Journal : les deux comptes peuvent seulement ajouter et lire des lignes.
GRANT SELECT, INSERT ON journal TO creno_back, creno_tools;
