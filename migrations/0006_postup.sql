-- Direct advancement (přímý postup) details and players added to a season by hand.
-- season_players.postup: '1.10' | '1.2' (Elo ČR standard list of that date) | 'mcech' | 'mcr' | NULL
ALTER TABLE season_players ADD COLUMN postup_elo INTEGER;  -- Elo ČR standard the Elo advancement was based on
ALTER TABLE season_players ADD COLUMN added_at INTEGER;    -- added by hand (from chess.cz), may have no games
