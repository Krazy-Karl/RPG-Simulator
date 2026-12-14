class_name GameClock
extends RefCounted
## Temps du jeu : 20 minutes réelles = 24 h. Saisons de 7 jours, jours plus longs l'été.

const TWILIGHT_H := 0.75
var minutes := 8.0 * 60.0  # jour 1 (indice 0), 8 h, printemps


func advance(real_sec: float) -> void:
	minutes += real_sec * Data.GAME_MIN_PER_SEC


func day() -> int:
	return int(minutes / 1440.0)


func hour() -> float:
	return fmod(minutes, 1440.0) / 60.0


func season() -> int:
	return (day() % (Data.DAYS_PER_SEASON * 4)) / Data.DAYS_PER_SEASON


func day_of_season() -> int:
	return day() % Data.DAYS_PER_SEASON + 1


func winter() -> bool:
	return season() == 3


func daylight_hours() -> float:
	var year := float(Data.DAYS_PER_SEASON * 4)
	var pos := fmod(minutes / 1440.0, year)
	return 12.0 + 4.0 * sin(TAU * (pos - Data.DAYS_PER_SEASON / 2.0) / year)


func sunrise() -> float:
	return 12.0 - daylight_hours() / 2.0


func sunset() -> float:
	return 12.0 + daylight_hours() / 2.0


## 0 = plein jour, 1 = nuit noire.
func darkness() -> float:
	var h := hour()
	var sr := sunrise()
	var ss := sunset()
	if h <= sr - TWILIGHT_H or h >= ss + TWILIGHT_H:
		return 1.0
	if h < sr + TWILIGHT_H:
		return 1.0 - (h - (sr - TWILIGHT_H)) / (2.0 * TWILIGHT_H)
	if h > ss - TWILIGHT_H:
		return (h - (ss - TWILIGHT_H)) / (2.0 * TWILIGHT_H)
	return 0.0


func is_night() -> bool:
	return darkness() > 0.5


## Lune : cycle de 8 jours (0 = nouvelle lune, 4 = pleine lune).
func moon() -> int:
	return day() % 8


func full_moon() -> bool:
	return moon() == 4


## La nuit de pleine lune : de 18 h le jour de pleine lune à 6 h le lendemain.
func full_moon_night() -> bool:
	return (moon() == 4 and hour() >= 18.0) or (moon() == 5 and hour() < 6.0)


func new_moon() -> bool:
	return moon() == 0


func label() -> String:
	var h := hour()
	return "%s j%d  %02d:%02d" % [Data.SEASONS[season()], day_of_season(), int(h), int(fmod(minutes, 60.0))]
