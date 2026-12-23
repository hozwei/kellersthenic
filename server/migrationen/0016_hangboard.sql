-- Das Drehboard heißt in der App „Hangboard“, wie es Kletternde nennen und suchen. Nur der mitgelieferte Name ändert sich; selbst vergebene bleiben.
UPDATE geraet SET name = 'Hangboard' WHERE typ = 'drehboard' AND name = 'Griffbrett';
