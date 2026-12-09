-- Voice messages: the length of a sent recording, shown on its player (browser recordings often do not report it).
ALTER TABLE dm_messages ADD COLUMN media_d REAL;
