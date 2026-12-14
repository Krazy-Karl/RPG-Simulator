extends Node
## Sons et musique (module global « Audio ») : réglages mémorisés, sons positionnés, musique jour/nuit.

var music_on := true
var sfx_on := true
var muted := false  # tests automatiques
var _streams := {}
var _last := {}
var _music: AudioStreamPlayer
var _track := ""


func _ready() -> void:
	var cf := ConfigFile.new()
	if FileAccess.file_exists("user://settings.cfg") and cf.load("user://settings.cfg") == OK:
		music_on = cf.get_value("audio", "music", true)
		sfx_on = cf.get_value("audio", "sfx", true)
	_music = AudioStreamPlayer.new()
	_music.volume_db = -12.0
	_music.finished.connect(_on_end)
	add_child(_music)


func save() -> void:
	var cf := ConfigFile.new()
	cf.set_value("audio", "music", music_on)
	cf.set_value("audio", "sfx", sfx_on)
	cf.save("user://settings.cfg")


func set_music(on: bool) -> void:
	music_on = on
	save()


func set_sfx(on: bool) -> void:
	sfx_on = on
	save()


## Joue un son ; avec une position, il est plus faible quand la caméra est loin.
func play(id: String, at = null, parent: Node = null) -> void:
	if not sfx_on or muted:
		return
	var now := Time.get_ticks_msec()
	if now - int(_last.get(id, 0)) < 90:
		return
	_last[id] = now
	if not _streams.has(id):
		var path := "res://assets/audio/sfx/%s.mp3" % id
		if not ResourceLoader.exists(path):
			return
		_streams[id] = load(path)
	if at == null or parent == null:
		var p := AudioStreamPlayer.new()
		p.stream = _streams[id]
		p.volume_db = -6.0
		p.finished.connect(p.queue_free)
		add_child(p)
		p.play()
		return
	var p2 := AudioStreamPlayer2D.new()
	p2.stream = _streams[id]
	p2.position = at
	p2.max_distance = 700.0
	p2.volume_db = -4.0
	p2.finished.connect(p2.queue_free)
	parent.add_child(p2)
	p2.play()


func update_music(night: bool) -> void:
	if not music_on or muted:
		if _music.playing:
			_music.stop()
		_track = ""
		return
	if _track == "" or (night and _track != "night") or (not night and _track == "night"):
		_play_track("night" if night else "day1")


func stop_music() -> void:
	_music.stop()
	_track = ""


func _play_track(id: String) -> void:
	_track = id
	var s: AudioStreamMP3 = load("res://assets/audio/music/%s.mp3" % id)
	s.loop = id == "night"
	_music.stream = s
	_music.volume_db = -40.0
	_music.play()
	create_tween().tween_property(_music, "volume_db", -12.0, 2.0)


func _on_end() -> void:
	if _track == "day1" or _track == "day2":
		_play_track("day2" if _track == "day1" else "day1")
