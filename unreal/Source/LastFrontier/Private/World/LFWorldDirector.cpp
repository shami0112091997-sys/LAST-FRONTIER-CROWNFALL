#include "World/LFWorldDirector.h"

#include "Enemy/LFEnemy.h"
#include "World/LFCapturePoint.h"
#include "Engine/DirectionalLight.h"
#include "Engine/ExponentialHeightFog.h"
#include "Engine/PointLight.h"
#include "Engine/SkyLight.h"
#include "Engine/StaticMeshActor.h"
#include "Components/ExponentialHeightFogComponent.h"
#include "Components/LightComponent.h"
#include "Components/PointLightComponent.h"
#include "Components/SkyLightComponent.h"
#include "Components/StaticMeshComponent.h"
#include "UObject/ConstructorHelpers.h"
#include "Engine/World.h"
#include "TimerManager.h"

ALFWorldDirector::ALFWorldDirector()
{
    PrimaryActorTick.bCanEverTick = false;

    static ConstructorHelpers::FObjectFinder<UStaticMesh> CubeAsset(TEXT("/Engine/BasicShapes/Cube.Cube"));
    static ConstructorHelpers::FObjectFinder<UStaticMesh> CylinderAsset(TEXT("/Engine/BasicShapes/Cylinder.Cylinder"));
    static ConstructorHelpers::FObjectFinder<UStaticMesh> ConeAsset(TEXT("/Engine/BasicShapes/Cone.Cone"));
    static ConstructorHelpers::FObjectFinder<UStaticMesh> SphereAsset(TEXT("/Engine/BasicShapes/Sphere.Sphere"));

    CubeMesh = CubeAsset.Object;
    CylinderMesh = CylinderAsset.Object;
    ConeMesh = ConeAsset.Object;
    SphereMesh = SphereAsset.Object;
}

void ALFWorldDirector::BeginPlay()
{
    Super::BeginPlay();
    UE_LOG(LogTemp, Display, TEXT("CROWNFALL_BOOT_WORLD_DIRECTOR_BEGINPLAY=M135"));
    if (!CubeMesh.Get() || !CylinderMesh.Get() || !ConeMesh.Get() || !SphereMesh.Get())
    {
        UE_LOG(LogTemp, Error, TEXT("CROWNFALL_BOOT_BASIC_SHAPES_MISSING"));
    }

    // Create the walkable ground immediately; defer the rest only on Android.
    // Each subsequent stage runs on another frame to avoid a single large
    // actor creation spike while the first gameplay frame is initializing.
    BuildGroundAndRoads();
#if PLATFORM_ANDROID
    NextWorldStage = 0;
    if (UWorld* World = GetWorld())
    {
        World->GetTimerManager().SetTimerForNextTick(this, &ALFWorldDirector::BuildNextStage);
    }
#else
    BuildVictorianStronghold();
    BuildIndustrialDistrict();
    BuildLighting();
    SpawnEnemies();
    SpawnAlliesAndPoints();
    UE_LOG(LogTemp, Display, TEXT("CROWNFALL_WORLD_READY_ALL_STAGES"));
    UE_LOG(LogTemp, Display, TEXT("CROWNFALL_M60_WORLD=READY"));
#endif
}

void ALFWorldDirector::BuildNextStage()
{
    UWorld* World = GetWorld();
    if (!World)
    {
        return;
    }

    const int32 CurrentStage = NextWorldStage++;
    switch (CurrentStage)
    {
    case 0: BuildVictorianStronghold(); break;
    case 1: BuildIndustrialDistrict(); break;
    case 2: BuildLighting(); break;
    case 3: SpawnEnemies(); SpawnAlliesAndPoints(); break;
    default: return;
    }

    UE_LOG(LogTemp, Display, TEXT("CROWNFALL_WORLD_STAGE_COMPLETE=%d"), CurrentStage);
    if (NextWorldStage < 4)
    {
        World->GetTimerManager().SetTimerForNextTick(this, &ALFWorldDirector::BuildNextStage);
    }
    else
    {
        UE_LOG(LogTemp, Display, TEXT("CROWNFALL_WORLD_READY_ALL_STAGES"));
        UE_LOG(LogTemp, Display, TEXT("CROWNFALL_M60_WORLD=READY"));
    }
}

AStaticMeshActor* ALFWorldDirector::SpawnShape(
    UStaticMesh* Mesh,
    const FVector& Location,
    const FVector& Scale,
    const FRotator& Rotation,
    const TCHAR* Label)
{
    if (!Mesh || !GetWorld())
    {
        return nullptr;
    }

    FActorSpawnParameters Params;
    Params.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AlwaysSpawn;

    AStaticMeshActor* Actor = GetWorld()->SpawnActor<AStaticMeshActor>(Location, Rotation, Params);
    if (!Actor)
    {
        return nullptr;
    }

    Actor->Tags.Add(FName(Label));
    Actor->SetActorScale3D(Scale);

    UStaticMeshComponent* MeshComponent = Actor->GetStaticMeshComponent();
    MeshComponent->SetStaticMesh(Mesh);
    MeshComponent->SetMobility(EComponentMobility::Static);
    MeshComponent->SetCollisionEnabled(ECollisionEnabled::QueryAndPhysics);
    MeshComponent->SetCollisionResponseToAllChannels(ECR_Block);

    return Actor;
}

void ALFWorldDirector::BuildGroundAndRoads()
{
    // Main ground slab.
    SpawnShape(CubeMesh, FVector(0.0, 0.0, -30.0), FVector(70.0, 48.0, 0.3), FRotator::ZeroRotator, TEXT("CrownfallGround"));

    // Central boulevard and side streets.
    SpawnShape(CubeMesh, FVector(0.0, 0.0, 2.0), FVector(7.5, 47.0, 0.05), FRotator::ZeroRotator, TEXT("RoyalBoulevard"));
    SpawnShape(CubeMesh, FVector(-2800.0, 0.0, 2.0), FVector(3.0, 47.0, 0.05), FRotator::ZeroRotator, TEXT("WestStreet"));
    SpawnShape(CubeMesh, FVector(2800.0, 0.0, 2.0), FVector(3.0, 47.0, 0.05), FRotator::ZeroRotator, TEXT("EastStreet"));

    for (int32 Y = -3600; Y <= 3600; Y += 900)
    {
        SpawnShape(CubeMesh, FVector(0.0, static_cast<float>(Y), 5.0), FVector(62.0, 1.5, 0.08), FRotator::ZeroRotator, TEXT("CrossStreet"));
    }
}

void ALFWorldDirector::BuildVictorianStronghold()
{
    // Palace body.
    SpawnShape(CubeMesh, FVector(0.0, 2900.0, 500.0), FVector(16.0, 8.0, 5.0), FRotator::ZeroRotator, TEXT("CrownfallPalace"));
    SpawnShape(CubeMesh, FVector(0.0, 2900.0, 1050.0), FVector(9.0, 5.0, 1.0), FRotator::ZeroRotator, TEXT("PalaceUpper"));

    // Palace towers and pointed roofs.
    const float TowerX[] = {-1350.0f, 1350.0f};
    for (float X : TowerX)
    {
        SpawnShape(CylinderMesh, FVector(X, 2900.0, 650.0), FVector(3.0, 3.0, 6.5), FRotator::ZeroRotator, TEXT("PalaceTower"));
        SpawnShape(ConeMesh, FVector(X, 2900.0, 1425.0), FVector(3.6, 3.6, 3.2), FRotator::ZeroRotator, TEXT("PalaceSpire"));
    }

    // Defensive walls with a central gate.
    for (int32 X = -5400; X <= 5400; X += 900)
    {
        if (FMath::Abs(X) > 900)
        {
            SpawnShape(CubeMesh, FVector(static_cast<float>(X), 1900.0, 220.0), FVector(4.0, 1.2, 2.2), FRotator::ZeroRotator, TEXT("StrongholdWall"));
        }
    }

    SpawnShape(CubeMesh, FVector(-1200.0, 1900.0, 420.0), FVector(2.5, 2.5, 4.2), FRotator::ZeroRotator, TEXT("GateTower"));
    SpawnShape(CubeMesh, FVector(1200.0, 1900.0, 420.0), FVector(2.5, 2.5, 4.2), FRotator::ZeroRotator, TEXT("GateTower"));
    SpawnShape(CubeMesh, FVector(0.0, 1900.0, 740.0), FVector(10.0, 2.0, 1.2), FRotator::ZeroRotator, TEXT("GateBridge"));

    // Victorian city blocks.
    for (int32 Side = -1; Side <= 1; Side += 2)
    {
        for (int32 Row = -3; Row <= 2; ++Row)
        {
            const float X = Side * (1700.0f + (Row % 2 == 0 ? 350.0f : 0.0f));
            const float Y = Row * 900.0f;
            const float HeightScale = 6.0f + 1.5f * static_cast<float>((Row + 4) % 3); // 30-45 m castles

            SpawnShape(CubeMesh, FVector(X, Y, HeightScale * 50.0f), FVector(8.0, 5.8, HeightScale), FRotator::ZeroRotator, TEXT("VictorianBlock"));
            SpawnShape(ConeMesh, FVector(X, Y, HeightScale * 100.0f + 220.0f), FVector(5.5, 4.0, 1.8), FRotator(0.0, 45.0, 0.0), TEXT("VictorianRoof"));
        }
    }
}

void ALFWorldDirector::BuildIndustrialDistrict()
{
    // Steam generator district on the west side.
    for (int32 I = 0; I < 4; ++I)
    {
        const float X = -3900.0f + I * 600.0f;
        const float Y = -2100.0f + (I % 2) * 550.0f;

        SpawnShape(CylinderMesh, FVector(X, Y, 250.0), FVector(2.2, 2.2, 5.0), FRotator::ZeroRotator, TEXT("SteamBoiler"));
        SpawnShape(CylinderMesh, FVector(X + 180.0f, Y + 140.0f, 620.0), FVector(0.65, 0.65, 7.0), FRotator::ZeroRotator, TEXT("SmokeStack"));
        SpawnShape(SphereMesh, FVector(X, Y, 560.0), FVector(2.35, 2.35, 1.1), FRotator::ZeroRotator, TEXT("BoilerCap"));
    }

    // Crates and barricades create combat cover.
    for (int32 I = 0; I < 12; ++I)
    {
        const float X = -2600.0f + static_cast<float>((I * 733) % 5200);
        const float Y = -2700.0f + static_cast<float>((I * 997) % 4300);
        SpawnShape(CubeMesh, FVector(X, Y, 90.0), FVector(1.8, 1.8, 1.8), FRotator(0.0, static_cast<float>((I * 31) % 180), 0.0), TEXT("CombatCrate"));
    }
}

void ALFWorldDirector::BuildLighting()
{
    if (!GetWorld())
    {
        return;
    }

    ADirectionalLight* Sun = GetWorld()->SpawnActor<ADirectionalLight>(FVector::ZeroVector, FRotator(-48.0, -35.0, 0.0));
    if (Sun && Sun->GetLightComponent())
    {
        // Moonlight over the phosphorescent Victorian city.
        Sun->GetLightComponent()->SetIntensity(1.6f);
        Sun->GetLightComponent()->SetLightColor(FLinearColor(0.55f, 0.7f, 1.0f));
    }

    ASkyLight* Sky = GetWorld()->SpawnActor<ASkyLight>();
    if (Sky && Sky->GetLightComponent())
    {
        Sky->GetLightComponent()->SetIntensity(0.75f);
    }

    AExponentialHeightFog* Fog = GetWorld()->SpawnActor<AExponentialHeightFog>();
    if (Fog && Fog->GetComponent())
    {
        Fog->GetComponent()->SetFogDensity(0.012f);
        Fog->GetComponent()->SetFogHeightFalloff(0.35f);
        Fog->GetComponent()->SetFogInscatteringColor(FLinearColor(0.10f, 0.16f, 0.20f));
    }

    // Warm gas lamps along the boulevard.
    // Lower the dynamic light count on Android; keep the original PC layout.
    const int32 LampSpacing = PLATFORM_ANDROID ? 1500 : 750;
    for (int32 Y = -3000; Y <= 3000; Y += LampSpacing)
    {
        for (int32 Side = -1; Side <= 1; Side += 2)
        {
            const FVector LampLocation(900.0f * Side, static_cast<float>(Y), 320.0f);
            APointLight* Lamp = GetWorld()->SpawnActor<APointLight>(LampLocation, FRotator::ZeroRotator);
            if (Lamp && Lamp->GetLightComponent())
            {
                Lamp->GetLightComponent()->SetIntensity(2600.0f);
                if (UPointLightComponent* PointComponent = Cast<UPointLightComponent>(Lamp->GetLightComponent()))
                {
                    PointComponent->SetAttenuationRadius(900.0f);
                }
                Lamp->GetLightComponent()->SetLightColor(FLinearColor(0.25f, 1.0f, 0.85f)); // phosphorescent
            }
        }
    }
}

void ALFWorldDirector::SpawnEnemies()
{
    UWorld* World = GetWorld();
    if (!World)
    {
        UE_LOG(LogTemp, Error, TEXT("CROWNFALL_ENEMY_SPAWN_WORLD_MISSING"));
        return;
    }

    const FVector EnemySpawns[] =
    {
        FVector(-1200.0, -2200.0, 140.0),
        FVector(1500.0, -1800.0, 140.0),
        FVector(-2400.0, 400.0, 140.0),
        FVector(2400.0, 700.0, 140.0),
        FVector(-1800.0, 1450.0, 140.0),
        FVector(1900.0, 1450.0, 140.0)
    };

    int32 SpawnedEnemies = 0;
    for (const FVector& Location : EnemySpawns)
    {
        if (World->SpawnActor<ALFEnemy>(ALFEnemy::StaticClass(), Location, FRotator::ZeroRotator))
        {
            ++SpawnedEnemies;
        }
    }

    UE_LOG(LogTemp, Display, TEXT("CROWNFALL_ENEMIES_SPAWNED=%d"), SpawnedEnemies);
    const int32 ExpectedEnemies = static_cast<int32>(UE_ARRAY_COUNT(EnemySpawns));
    if (SpawnedEnemies != ExpectedEnemies)
    {
        UE_LOG(LogTemp, Error, TEXT("CROWNFALL_ENEMY_SPAWN_INCOMPLETE=%d_OF_%d"),
            SpawnedEnemies, ExpectedEnemies);
    }
}


void ALFWorldDirector::SpawnAlliesAndPoints()
{
    UWorld* World = GetWorld();
    if (!World) { return; }
    // Two allies start near the player spawn on the royal avenue.
    const FVector AllySpawns[] = { FVector(-350.0, -3000.0, 140.0), FVector(350.0, -3000.0, 140.0) };
    for (const FVector& Location : AllySpawns)
    {
        if (ALFEnemy* Ally = World->SpawnActor<ALFEnemy>(ALFEnemy::StaticClass(), Location, FRotator(0.0, 90.0, 0.0)))
        {
            Ally->SetAlly(true);
        }
    }
    // Domination points: A west district, B royal avenue centre, C palace gate.
    struct FPointDef { const TCHAR* Label; FVector Location; };
    const FPointDef Points[] = {
        { TEXT("A"), FVector(-2800.0, -900.0, 60.0) },
        { TEXT("B"), FVector(0.0, 0.0, 60.0) },
        { TEXT("C"), FVector(0.0, 1500.0, 60.0) }
    };
    for (const FPointDef& Def : Points)
    {
        if (ALFCapturePoint* Point = World->SpawnActor<ALFCapturePoint>(
                ALFCapturePoint::StaticClass(), Def.Location, FRotator::ZeroRotator))
        {
            Point->InitPoint(FString(Def.Label));
        }
    }
    UE_LOG(LogTemp, Display, TEXT("CROWNFALL_ALLIES_AND_POINTS_READY"));
}
