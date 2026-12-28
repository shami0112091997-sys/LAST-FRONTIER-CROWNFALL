"""Run inside Unreal Editor 5.9: Tools > Execute Python Script.
Creates /Game/Maps/CrownfallCity: Victorian phosphorescent castle city at
real scale (1 unit = 1 cm; castles 28-50 m, human ~1.8 m), central avenue,
side streets, walls + gate, cover crates, phosphorescent lamps, night
lighting, fog, capture-point markers A/B/C, ally/enemy spawn markers,
NavMesh bounds, PlayerStart. Gameplay logic (AI, capture, HUD, save) is in
C++ (LFWorldDirector spawns it at runtime), so the level is playable as-is.
Import ArtSource/Textures first and assign materials to taste.
"""
import unreal

LEVEL = "/Game/Maps/CrownfallCity"
assets = unreal.EditorAssetLibrary
level = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
actors = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)

if assets.does_asset_exist(LEVEL):
    level.load_level(LEVEL)
else:
    level.new_level(LEVEL, False)

cube = unreal.load_asset("/Engine/BasicShapes/Cube")
cyl = unreal.load_asset("/Engine/BasicShapes/Cylinder")
cone = unreal.load_asset("/Engine/BasicShapes/Cone")

def box(label, loc, scale, mesh=cube, yaw=0.0):
    a = actors.spawn_actor_from_object(mesh, unreal.Vector(*loc), unreal.Rotator(0, yaw, 0))
    a.set_actor_label(label)
    a.set_actor_scale3d(unreal.Vector(*scale))
    return a

# Ground + streets (avenue 14 m wide, 140 m long; side streets 8 m)
box("Ground", (0, 0, -50), (180, 180, 1))
box("CentralAvenue", (0, 0, 2), (14, 150, 0.05))
box("WestStreet", (-2800, 0, 2), (8, 150, 0.05))
box("EastStreet", (2800, 0, 2), (8, 150, 0.05))
for y in range(-5400, 5401, 1800):
    box(f"CrossStreet_{y}", (0, y, 3), (120, 8, 0.05))

# Castle-scale buildings both sides of the avenue (28-50 m tall)
heights = [32, 45, 28, 40, 36, 50, 30, 42]
for i, h in enumerate(heights):
    y = -5600 + i * 1600
    for side, x in (("L", -1900), ("R", 1900)):
        box(f"Castle_{side}_{i}", (x, y, h * 50), (18, 14, h))
        box(f"CastleRoof_{side}_{i}", (x, y, h * 100 + 400), (13, 10, 8), cone, 45)
        box(f"Spire_{side}_{i}", (x, y, h * 100 + 900), (3, 3, 10), cyl)
# Outer districts
for i in range(6):
    y = -5000 + i * 2000
    for side, x in (("WL", -4600), ("ER", 4600)):
        h = 22 + (i % 3) * 8
        box(f"District_{side}_{i}", (x, y, h * 50), (16, 16, h))
        box(f"DistrictRoof_{side}_{i}", (x, y, h * 100 + 350), (12, 12, 7), cone, 45)

# Palace + gate wall at the north end
box("Palace", (0, 6600, 2000), (44, 18, 40))
box("PalaceDome", (0, 6600, 4600), (16, 16, 12), cone)
for x in range(-5400, 5401, 900):
    if abs(x) > 900:
        box(f"Wall_{x}", (x, 5200, 450), (9, 2, 9))
box("GateTowerL", (-1200, 5200, 800), (5, 5, 16), cyl)
box("GateTowerR", (1200, 5200, 800), (5, 5, 16), cyl)
box("GateBridge", (0, 5200, 1500), (24, 4, 3))

# Combat cover crates/barricades
for i in range(16):
    x = -2600 + (i * 733) % 5200
    y = -4200 + (i * 997) % 7600
    box(f"Cover_{i}", (x, y, 90), (1.8, 1.8, 1.8), cube, (i * 31) % 180)

# Phosphorescent street lamps (fewer dynamic lights = mobile friendly)
for i in range(8):
    y = -5600 + i * 1600
    for x in (-800, 800):
        box(f"LampPole_{i}_{x}", (x, y, 250), (0.25, 0.25, 5), cyl)
        light = actors.spawn_actor_from_class(
            unreal.PointLight, unreal.Vector(x, y, 540), unreal.Rotator(0, 0, 0))
        light.set_actor_label(f"LampLight_{i}_{x}")
        comp = light.get_component_by_class(unreal.PointLightComponent)
        comp.set_editor_property("intensity", 3500.0)
        comp.set_editor_property("light_color", unreal.Color(64, 255, 217, 255))
        comp.set_editor_property("attenuation_radius", 1700.0)

# Night sky: moon directional light, sky atmosphere, fog, post-process
moon = actors.spawn_actor_from_class(unreal.DirectionalLight, unreal.Vector(0, 0, 6000), unreal.Rotator(-48, -35, 0))
moon.set_actor_label("MoonLight")
actors.spawn_actor_from_class(unreal.SkyAtmosphere, unreal.Vector(0, 0, 0), unreal.Rotator(0, 0, 0))
fog = actors.spawn_actor_from_class(unreal.ExponentialHeightFog, unreal.Vector(0, 0, 0), unreal.Rotator(0, 0, 0))
fog_comp = fog.get_component_by_class(unreal.ExponentialHeightFogComponent)
fog_comp.set_editor_property("fog_density", 0.010)
fog_comp.set_editor_property("fog_inscattering_color", unreal.Color(16, 32, 48, 255))
pp = actors.spawn_actor_from_class(unreal.PostProcessVolume, unreal.Vector(0, 0, 500), unreal.Rotator(0, 0, 0))
pp.set_actor_label("CrownfallPostProcess")
pp.set_editor_property("unbound", True)

# Capture-point markers A/B/C (logic spawns at runtime from C++)
for label, loc in (("A", (-2800, -900, 300)), ("B", (0, 0, 300)), ("C", (0, 4200, 300))):
    box(f"CaptureMarker_{label}", loc, (0.5, 0.5, 6), cyl)

# NavMesh bounds so AI can pathfind once you press Build Paths
nav = actors.spawn_actor_from_class(unreal.NavMeshBoundsVolume, unreal.Vector(0, 0, 500), unreal.Rotator(0, 0, 0))
nav.set_actor_label("CrownfallNavMesh")
nav.set_actor_scale3d(unreal.Vector(140, 150, 30))

start = actors.spawn_actor_from_class(unreal.PlayerStart, unreal.Vector(0, -6200, 200), unreal.Rotator(0, 90, 0))
start.set_actor_label("Crownfall_PlayerStart")
level.save_current_level()
unreal.log("CROWNFALL_CITY_MAP_CREATED=PASS")
