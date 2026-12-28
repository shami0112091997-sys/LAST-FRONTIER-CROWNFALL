#include "Enemy/LFEnemy.h"
#include "Character/LFCharacter.h"
#include "Core/LFGameState.h"
#include "AIController.h"
#include "Components/CapsuleComponent.h"
#include "Components/StaticMeshComponent.h"
#include "EngineUtils.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "Kismet/GameplayStatics.h"
#include "UObject/ConstructorHelpers.h"

ALFEnemy::ALFEnemy()
{
    PrimaryActorTick.bCanEverTick = true;
    PrimaryActorTick.TickInterval = 0.05f; // 20 Hz AI: smooth but cheap on mobile
    GetCapsuleComponent()->InitCapsuleSize(42.0f, 92.0f);
    AIControllerClass = AAIController::StaticClass();
    AutoPossessAI = EAutoPossessAI::PlacedInWorldOrSpawned;
    GetCharacterMovement()->MaxWalkSpeed = ChaseSpeed;
    GetCharacterMovement()->bOrientRotationToMovement = true;
    bUseControllerRotationYaw = false;

    ArmorBody = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("ArmorBody"));
    ArmorBody->SetupAttachment(GetCapsuleComponent());
    ArmorBody->SetRelativeScale3D(FVector(0.72f, 0.52f, 1.7f));
    ArmorBody->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    RifleBody = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("RifleBody"));
    RifleBody->SetupAttachment(GetCapsuleComponent());
    RifleBody->SetRelativeLocation(FVector(48.0f, 26.0f, 28.0f));
    RifleBody->SetRelativeScale3D(FVector(0.8f, 0.09f, 0.1f));
    RifleBody->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    static ConstructorHelpers::FObjectFinder<UStaticMesh> Cube(TEXT("/Engine/BasicShapes/Cube.Cube"));
    if (Cube.Succeeded()) { ArmorBody->SetStaticMesh(Cube.Object); RifleBody->SetStaticMesh(Cube.Object); }
}

void ALFEnemy::SetAlly(bool bInAlly)
{
    bAlly = bInAlly;
    if (bAlly) { ShootDamage = 11.0f; ChaseSpeed = 500.0f; }
}

void ALFEnemy::BeginPlay()
{
    Super::BeginPlay();
    Health = MaxHealth;
    HomeLocation = GetActorLocation();
    PatrolTarget = HomeLocation;
    GetCharacterMovement()->MaxWalkSpeed = ChaseSpeed;
    ThinkTimer = FMath::FRandRange(0.0f, 0.4f); // stagger AI thinking
}

bool ALFEnemy::HasLineOfSight(AActor* Target) const
{
    if (!Target || !GetWorld()) { return false; }
    const FVector Start = GetActorLocation() + FVector(0.0f, 0.0f, 60.0f);
    const FVector End = Target->GetActorLocation() + FVector(0.0f, 0.0f, 40.0f);
    FHitResult Hit;
    FCollisionQueryParams Params(SCENE_QUERY_STAT(CrownfallLOS), true, this);
    if (!GetWorld()->LineTraceSingleByChannel(Hit, Start, End, ECC_Visibility, Params)) { return true; }
    return Hit.GetActor() == Target;
}

AActor* ALFEnemy::FindTarget() const
{
    AActor* Best = nullptr;
    float BestDist = SightRange;
    if (bAlly)
    {
        for (TActorIterator<ALFEnemy> It(GetWorld()); It; ++It)
        {
            if (It->IsAlly() || *It == this) { continue; }
            const float D = FVector::Dist(GetActorLocation(), It->GetActorLocation());
            if (D < BestDist && HasLineOfSight(*It)) { BestDist = D; Best = *It; }
        }
        return Best;
    }
    // Enemies target the player first, then allies.
    if (ACharacter* Player = UGameplayStatics::GetPlayerCharacter(this, 0))
    {
        const float D = FVector::Dist(GetActorLocation(), Player->GetActorLocation());
        if (D < SightRange && HasLineOfSight(Player)) { return Player; }
        BestDist = D;
    }
    for (TActorIterator<ALFEnemy> It(GetWorld()); It; ++It)
    {
        if (!It->IsAlly()) { continue; }
        const float D = FVector::Dist(GetActorLocation(), It->GetActorLocation());
        if (D < BestDist && HasLineOfSight(*It)) { BestDist = D; Best = *It; }
    }
    return Best;
}

void ALFEnemy::MoveToward(const FVector& Goal, float Scale)
{
    FVector Delta = Goal - GetActorLocation();
    Delta.Z = 0.0f;
    if (Delta.Size() > 60.0f) { AddMovementInput(Delta.GetSafeNormal(), Scale); }
}

void ALFEnemy::ShootAt(AActor* Target)
{
    if (!Target || FireCooldown > 0.0f) { return; }
    FireCooldown = FMath::FRandRange(0.55f, 1.05f); // burst pacing, fair on mobile
    // Accuracy falls with distance and while the target moves fast.
    const float Dist = FVector::Dist(GetActorLocation(), Target->GetActorLocation());
    float HitChance = FMath::Clamp(0.72f - Dist / 9000.0f, 0.18f, 0.72f);
    if (ACharacter* TC = Cast<ACharacter>(Target))
    {
        if (TC->GetVelocity().Size2D() > 600.0f) { HitChance *= 0.55f; }
    }
    if (FMath::FRand() < HitChance && HasLineOfSight(Target))
    {
        UGameplayStatics::ApplyDamage(Target, ShootDamage, GetController(), this, UDamageType::StaticClass());
    }
}

void ALFEnemy::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    FireCooldown = FMath::Max(0.0f, FireCooldown - DeltaSeconds);
    ThinkTimer -= DeltaSeconds;
    if (ThinkTimer <= 0.0f)
    {
        ThinkTimer = 0.25f;
        CurrentTarget = FindTarget();
        if (CurrentTarget.IsValid())
        {
            LastKnownTarget = CurrentTarget->GetActorLocation();
            bHasLastKnown = true;
        }
        if (FMath::FRand() < 0.3f) { StrafeSign *= -1.0f; }
    }

    AActor* Target = CurrentTarget.Get();
    const bool bHurt = Health < MaxHealth * 0.35f;

    if (Target)
    {
        const float Dist = FVector::Dist(GetActorLocation(), Target->GetActorLocation());
        // Face the target while fighting.
        FVector ToTarget = Target->GetActorLocation() - GetActorLocation();
        ToTarget.Z = 0.0f;
        SetActorRotation(FMath::RInterpTo(GetActorRotation(), ToTarget.Rotation(), DeltaSeconds, 6.0f));

        if (bHurt && !bAlly)
        {
            // Seek cover: back away diagonally (flank) instead of standing in fire.
            const FVector Away = -ToTarget.GetSafeNormal();
            const FVector Side = FVector::CrossProduct(FVector::UpVector, ToTarget.GetSafeNormal()) * StrafeSign;
            MoveToward(GetActorLocation() + (Away + Side) * 600.0f, 1.0f);
        }
        else if (Dist > ShootRange * 0.75f)
        {
            MoveToward(Target->GetActorLocation(), 1.0f); // chase into range
        }
        else if (Dist > MeleeRange)
        {
            // Strafe at fighting distance and shoot.
            const FVector Side = FVector::CrossProduct(FVector::UpVector, ToTarget.GetSafeNormal()) * StrafeSign;
            MoveToward(GetActorLocation() + Side * 500.0f, 0.55f);
        }
        if (Dist <= ShootRange) { ShootAt(Target); }
        if (Dist <= MeleeRange && FireCooldown <= 0.0f)
        {
            FireCooldown = 1.0f;
            UGameplayStatics::ApplyDamage(Target, MeleeDamage, GetController(), this, UDamageType::StaticClass());
        }
        return;
    }

    if (bHasLastKnown && FVector::Dist2D(GetActorLocation(), LastKnownTarget) > 220.0f)
    {
        MoveToward(LastKnownTarget, 0.9f); // investigate last known position
        return;
    }
    bHasLastKnown = false;

    if (bAlly)
    {
        // Follow the player at a respectful distance.
        if (ACharacter* Player = UGameplayStatics::GetPlayerCharacter(this, 0))
        {
            const float D = FVector::Dist2D(GetActorLocation(), Player->GetActorLocation());
            if (D > 520.0f) { MoveToward(Player->GetActorLocation(), D > 1400.0f ? 1.0f : 0.7f); }
        }
        return;
    }

    // Patrol around home.
    if (FVector::Dist2D(GetActorLocation(), PatrolTarget) < 160.0f)
    {
        PatrolTarget = HomeLocation + FVector(FMath::FRandRange(-1400.0f, 1400.0f),
                                              FMath::FRandRange(-1400.0f, 1400.0f), 0.0f);
    }
    MoveToward(PatrolTarget, 0.45f);
}

float ALFEnemy::TakeDamage(float DamageAmount, FDamageEvent const& DamageEvent, AController* EventInstigator, AActor* DamageCauser)
{
    const float Applied = Super::TakeDamage(DamageAmount, DamageEvent, EventInstigator, DamageCauser);
    const float ActualDamage = Applied > 0.0f ? Applied : DamageAmount;
    Health -= ActualDamage;
    // Being shot reveals the attacker.
    if (DamageCauser)
    {
        LastKnownTarget = DamageCauser->GetActorLocation();
        bHasLastKnown = true;
    }
    if (Health <= 0.0f)
    {
        if (ALFGameState* GS = Cast<ALFGameState>(UGameplayStatics::GetGameState(this)))
        {
            GS->RegisterKill(!bAlly); // enemy death scores for player team and vice versa
        }
        Destroy();
    }
    return ActualDamage;
}
