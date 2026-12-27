#include "World/LFCapturePoint.h"
#include "Character/LFCharacter.h"
#include "Core/LFGameState.h"
#include "Enemy/LFEnemy.h"
#include "Components/PointLightComponent.h"
#include "Components/StaticMeshComponent.h"
#include "EngineUtils.h"
#include "Kismet/GameplayStatics.h"
#include "UObject/ConstructorHelpers.h"

ALFCapturePoint::ALFCapturePoint()
{
    PrimaryActorTick.bCanEverTick = true;
    PrimaryActorTick.TickInterval = 0.2f; // cheap on mobile
    RootComponent = CreateDefaultSubobject<USceneComponent>(TEXT("Root"));
    Beacon = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("Beacon"));
    Beacon->SetupAttachment(RootComponent);
    Beacon->SetRelativeScale3D(FVector(0.4f, 0.4f, 6.0f));
    Beacon->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    static ConstructorHelpers::FObjectFinder<UStaticMesh> Cyl(TEXT("/Engine/BasicShapes/Cylinder.Cylinder"));
    if (Cyl.Succeeded()) { Beacon->SetStaticMesh(Cyl.Object); }
    BeaconLight = CreateDefaultSubobject<UPointLightComponent>(TEXT("BeaconLight"));
    BeaconLight->SetupAttachment(RootComponent);
    BeaconLight->SetRelativeLocation(FVector(0.0f, 0.0f, 350.0f));
    BeaconLight->SetIntensity(3000.0f);
    BeaconLight->SetAttenuationRadius(1400.0f);
    BeaconLight->SetLightColor(FLinearColor(1.0f, 0.8f, 0.3f));
}

void ALFCapturePoint::InitPoint(const FString& InLabel) { Label = InLabel; }

void ALFCapturePoint::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    const float Radius = 650.0f;
    int32 PlayerSide = 0;
    int32 EnemySide = 0;
    if (ACharacter* Player = UGameplayStatics::GetPlayerCharacter(this, 0))
    {
        if (FVector::Dist2D(Player->GetActorLocation(), GetActorLocation()) < Radius) { PlayerSide += 2; }
    }
    for (TActorIterator<ALFEnemy> It(GetWorld()); It; ++It)
    {
        if (FVector::Dist2D(It->GetActorLocation(), GetActorLocation()) < Radius)
        {
            if (It->IsAlly()) { PlayerSide += 1; } else { EnemySide += 1; }
        }
    }
    const float Rate = 0.12f * DeltaSeconds * 5.0f; // TickInterval compensated
    if (PlayerSide > EnemySide) { Progress = FMath::Min(1.0f, Progress + Rate); }
    else if (EnemySide > PlayerSide) { Progress = FMath::Max(-1.0f, Progress - Rate); }

    const int32 NewOwner = (Progress >= 1.0f) ? 1 : ((Progress <= -1.0f) ? 2 : OwnerTeam);
    ALFGameState* GS = Cast<ALFGameState>(UGameplayStatics::GetGameState(this));
    if (NewOwner != OwnerTeam)
    {
        OwnerTeam = NewOwner;
        if (GS) { GS->RegisterCapture(OwnerTeam == 1); }
        BeaconLight->SetLightColor(OwnerTeam == 1 ? FLinearColor(0.2f, 1.0f, 0.85f) : FLinearColor(1.0f, 0.25f, 0.2f));
    }
    // Owned points drip score.
    ScoreTimer += DeltaSeconds;
    if (GS && OwnerTeam != 0 && ScoreTimer >= 5.0f)
    {
        ScoreTimer = 0.0f;
        if (OwnerTeam == 1) { GS->TeamScore += 10; if (GS->TeamScore >= 1000) { GS->EndMatch(true); } }
        else { GS->EnemyScore += 10; if (GS->EnemyScore >= 1000) { GS->EndMatch(false); } }
    }
}
