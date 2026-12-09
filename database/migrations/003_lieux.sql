-- Migration 003 : les sept lieux de démonstration (SPEC.md, « Lieux de démonstration »).
-- Le responsable choisit un lieu dans cette liste ; il n'en ajoute pas.
-- Les deux espaces d'un même site partagent les mêmes coordonnées, donc la même prévision météo.
--
-- Coordonnées relevées le 9 décembre 2026 :
-- - Liège, Namur : point de la commune sur Wikipédia (sites fictifs du club) ;
-- - Les Grands Malades : falaise « Rochers des Grands Malades », OpenStreetMap (way 520406973) ;
-- - Rochers de Beez : panneau « Rochers de Beez : escalade », OpenStreetMap (node 9281724823),
--   aucune source ne donnant la falaise elle-même ;
-- - Rochers de Freÿr : massif de Freÿr, Wikipédia.

INSERT INTO lieux (site, espace, latitude, longitude) VALUES
  ('Liège',              'salle',         50.63972, 5.57056),
  ('Liège',              'mur_exterieur', 50.63972, 5.57056),
  ('Namur',              'salle',         50.46700, 4.86700),
  ('Namur',              'mur_exterieur', 50.46700, 4.86700),
  ('Les Grands Malades', 'falaise',       50.46889, 4.89891),
  ('Rochers de Beez',    'falaise',       50.47927, 4.93897),
  ('Rochers de Freÿr',   'falaise',       50.22541, 4.89402);
