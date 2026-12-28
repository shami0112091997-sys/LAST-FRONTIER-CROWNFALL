#include "Character/LFCharacter.h"
#include "Camera/CameraComponent.h"
#include "Components/CapsuleComponent.h"
#include "Components/InputComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/Engine.h"
#include "Engine/GameViewportClient.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/SpringArmComponent.h"
#include "Kismet/GameplayStatics.h"
#include "TimerManager.h"
#include "UObject/ConstructorHelpers.h"

ALFCharacter::ALFCharacter()
{
    PrimaryActorTick.bCanEverTick = true;
    GetCapsuleComponent()->InitCapsuleSize(42.0f, 96.0f); // ~1.9 m human scale
    UCharacterMovementComponent* Move = GetCharacterMovement();
    Move->MaxWalkSpeed = WalkSpeed;
    Move->MaxWalkSpeedCrouched = CrouchSpeed;
    Move->JumpZVelocity = 640.0f;
    Move->AirControl = 0.35f;
    Move->bOrientRotationToMovement = false;
    Move->NavAgentProps.bCanCrouch = true;
    bUseControllerRotationPitch = false;
    bUseControllerRotationRoll = false;
    bUseControllerRotationYaw = true;

    CameraBoom = CreateDefaultSubobject<USpringArmComponent>(TEXT("CameraBoom"));
    CameraBoom->SetupAttachment(GetCapsuleComponent());
    CameraBoom->TargetArmLength = 0.0f; // true first person
    CameraBoom->SocketOffset = FVector(0.0f, 0.0f, 62.0f);
    CameraBoom->bUsePawnControlRotation = true;
    CameraBoom->bEnableCameraLag = false;

    FollowCamera = CreateDefaultSubobject<UCameraComponent>(TEXT("FollowCamera"));
    FollowCamera->SetupAttachment(CameraBoom, USpringArmComponent::SocketName);
    FollowCamera->bUsePawnControlRotation = false;
    FollowCamera->SetFieldOfView(92.0f);

    PlayerBody = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("PlayerBody"));
    PlayerBody->SetupAttachment(GetCapsuleComponent());
    PlayerBody->SetRelativeScale3D(FVector(0.55f, 0.42f, 1.65f));
    PlayerBody->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    PlayerBody->SetOwnerNoSee(true); // hidden in first person

    RifleBody = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("RifleBody"));
    RifleBody->SetupAttachment(FollowCamera);
    RifleBody->SetRelativeLocation(FVector(55.0f, 22.0f, -18.0f));
    RifleBody->SetRelativeScale3D(FVector(0.85f, 0.09f, 0.11f));
    RifleBody->SetCollisionEnabled(ECollisionEnabled::NoCollision);

    static ConstructorHelpers::FObjectFinder<UStaticMesh> CubeAsset(TEXT("/Engine/BasicShapes/Cube.Cube"));
    if (CubeAsset.Succeeded())
    {
        PlayerBody->SetStaticMesh(CubeAsset.Object);
        RifleBody->SetStaticMesh(CubeAsset.Object);
    }
}

void ALFCharacter::BeginPlay()
{
    Super::BeginPlay();
    Health = MaxHealth;
    AmmoInMag = MagazineSize;
}

void ALFCharacter::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    FireCooldown = FMath::Max(0.0f, FireCooldown - DeltaSeconds);
    if (bTriggerHeld) { FireOnce(); }

    // Health regeneration after 5 s without damage.
    if (Health > 0.0f && Health < MaxHealth && GetWorld() &&
        GetWorld()->GetTimeSeconds() - LastDamageTime > 5.0f)
    {
        Health = FMath::Min(MaxHealth, Health + 18.0f * DeltaSeconds);
    }

    // ADS: narrow FOV and centre the rifle; sprint widens FOV slightly.
    const bool bSprinting = bSprintHeld && !bAiming && GetVelocity().Size2D() > WalkSpeed * 0.8f;
    const float TargetFOV = bAiming ? 58.0f : (bSprinting ? 98.0f : 92.0f);
    FollowCamera->SetFieldOfView(FMath::FInterpTo(FollowCamera->FieldOfView, TargetFOV, DeltaSeconds, 12.0f));
    const FVector RifleTarget = bAiming ? FVector(48.0f, 0.0f, -11.0f) : FVector(55.0f, 22.0f, -18.0f);
    RifleBody->SetRelativeLocation(FMath::VInterpTo(RifleBody->GetRelativeLocation(), RifleTarget, DeltaSeconds, 14.0f));

    if (bSliding)
    {
        SlideTimeLeft -= DeltaSeconds;
        AddMovementInput(SlideDirection, 1.0f);
        if (SlideTimeLeft <= 0.0f)
        {
            bSliding = false;
            UnCrouch();
        }
    }
    GetCharacterMovement()->MaxWalkSpeed = bSliding ? 980.0f : (bAiming ? 330.0f : (bSprintHeld ? SprintSpeed : WalkSpeed));
}

void ALFCharacter::SetupPlayerInputComponent(UInputComponent* PlayerInputComponent)
{
    Super::SetupPlayerInputComponent(PlayerInputComponent);
    check(PlayerInputComponent);
    PlayerInputComponent->BindAxis(TEXT("MoveForward"), this, &ALFCharacter::MoveForward);
    PlayerInputComponent->BindAxis(TEXT("MoveRight"), this, &ALFCharacter::MoveRight);
    PlayerInputComponent->BindAxis(TEXT("Turn"), this, &ALFCharacter::Turn);
    PlayerInputComponent->BindAxis(TEXT("LookUp"), this, &ALFCharacter::LookUp);
    PlayerInputComponent->BindAction(TEXT("Jump"), IE_Pressed, this, &ACharacter::Jump);
    PlayerInputComponent->BindAction(TEXT("Jump"), IE_Released, this, &ACharacter::StopJumping);
    PlayerInputComponent->BindAction(TEXT("Fire"), IE_Pressed, this, &ALFCharacter::FirePressed);
    PlayerInputComponent->BindAction(TEXT("Fire"), IE_Released, this, &ALFCharacter::FireReleased);
    PlayerInputComponent->BindAction(TEXT("Reload"), IE_Pressed, this, &ALFCharacter::StartReload);
    PlayerInputComponent->BindAction(TEXT("Aim"), IE_Pressed, this, &ALFCharacter::AimPressed);
    PlayerInputComponent->BindAction(TEXT("Aim"), IE_Released, this, &ALFCharacter::AimReleased);
    PlayerInputComponent->BindAction(TEXT("Sprint"), IE_Pressed, this, &ALFCharacter::SprintPressed);
    PlayerInputComponent->BindAction(TEXT("Sprint"), IE_Released, this, &ALFCharacter::SprintReleased);
    PlayerInputComponent->BindAction(TEXT("Crouch"), IE_Pressed, this, &ALFCharacter::CrouchPressed);
    PlayerInputComponent->BindAction(TEXT("Crouch"), IE_Released, this, &ALFCharacter::CrouchReleased);
    PlayerInputComponent->BindTouch(IE_Pressed, this, &ALFCharacter::TouchPressed);
}

void ALFCharacter::MoveForward(float Value)
{
    if (Controller && !FMath::IsNearlyZero(Value))
    {
        const FRotator YawRotation(0.0f, Controller->GetControlRotation().Yaw, 0.0f);
        AddMovementInput(FRotationMatrix(YawRotation).GetUnitAxis(EAxis::X), Value);
    }
}
void ALFCharacter::MoveRight(float Value)
{
    if (Controller && !FMath::IsNearlyZero(Value))
    {
        const FRotator YawRotation(0.0f, Controller->GetControlRotation().Yaw, 0.0f);
        AddMovementInput(FRotationMatrix(YawRotation).GetUnitAxis(EAxis::Y), Value);
    }
}
void ALFCharacter::Turn(float Value) { AddControllerYawInput(Value * (bAiming ? 0.55f : 1.0f)); }
void ALFCharacter::LookUp(float Value) { AddControllerPitchInput(Value * (bAiming ? 0.55f : 1.0f)); }
void ALFCharacter::FirePressed() { bTriggerHeld = true; FireOnce(); }
void ALFCharacter::FireReleased() { bTriggerHeld = false; }
void ALFCharacter::AimPressed() { bAiming = true; }
void ALFCharacter::AimReleased() { bAiming = false; }
void ALFCharacter::SprintPressed() { bSprintHeld = true; }
void ALFCharacter::SprintReleased() { bSprintHeld = false; }

void ALFCharacter::CrouchPressed()
{
    // Sprint + crouch = slide; otherwise crouch.
    if (bSprintHeld && GetVelocity().Size2D() > 500.0f && GetCharacterMovement()->IsMovingOnGround())
    {
        bSliding = true;
        SlideTimeLeft = 0.85f;
        SlideDirection = GetVelocity().GetSafeNormal2D();
        Crouch();
    }
    else { Crouch(); }
}
void ALFCharacter::CrouchReleased() { if (!bSliding) { UnCrouch(); } }

void ALFCharacter::StartReload()
{
    if (bReloading || AmmoInMag >= MagazineSize || ReserveAmmo <= 0 || !GetWorld()) { return; }
    bReloading = true;
    GetWorld()->GetTimerManager().SetTimer(ReloadTimer, this, &ALFCharacter::FinishReload, ReloadSeconds, false);
}
void ALFCharacter::FinishReload()
{
    const int32 Needed = MagazineSize - AmmoInMag;
    const int32 Taken = FMath::Min(Needed, ReserveAmmo);
    AmmoInMag += Taken;
    ReserveAmmo -= Taken;
    bReloading = false;
}

void ALFCharacter::FireOnce()
{
    if (!GetWorld() || !FollowCamera || bReloading || FireCooldown > 0.0f) { return; }
    if (AmmoInMag <= 0) { StartReload(); return; }
    AmmoInMag -= 1;
    FireCooldown = FireInterval;

    // Spread: tight while aiming, wider hip-fire; small camera recoil kick.
    const float SpreadDeg = bAiming ? 0.25f : 1.6f;
    FVector Direction = FollowCamera->GetForwardVector();
    Direction = FMath::VRandCone(Direction, FMath::DegreesToRadians(SpreadDeg));
    AddControllerPitchInput(-0.22f);

    const FVector Start = FollowCamera->GetComponentLocation();
    const FVector End = Start + Direction * FireRange;
    FHitResult Hit;
    FCollisionQueryParams Params(SCENE_QUERY_STAT(CrownfallFire), true, this);
    if (GetWorld()->LineTraceSingleByChannel(Hit, Start, End, ECC_Visibility, Params))
    {
        float Damage = FireDamage;
        // Headshot: hit near the top of a character capsule.
        if (ACharacter* HitChar = Cast<ACharacter>(Hit.GetActor()))
        {
            if (Hit.ImpactPoint.Z > HitChar->GetActorLocation().Z + 55.0f) { Damage *= HeadshotMultiplier; }
        }
        UGameplayStatics::ApplyPointDamage(Hit.GetActor(), Damage, Direction, Hit,
            GetController(), this, UDamageType::StaticClass());
    }
    if (AmmoInMag == 0) { StartReload(); }
}

void ALFCharacter::TouchPressed(ETouchIndex::Type FingerIndex, FVector Location)
{
    if (!GEngine || !GEngine->GameViewport || !GEngine->GameViewport->Viewport) { return; }
    const FIntPoint Size = GEngine->GameViewport->Viewport->GetSizeXY();
    if (Size.X > 0 && Location.X > static_cast<float>(Size.X) * 0.62f) { FirePressed(); }
}

float ALFCharacter::TakeDamage(float DamageAmount, FDamageEvent const& DamageEvent, AController* EventInstigator, AActor* DamageCauser)
{
    const float Applied = Super::TakeDamage(DamageAmount, DamageEvent, EventInstigator, DamageCauser);
    const float ActualDamage = Applied > 0.0f ? Applied : DamageAmount;
    Health -= ActualDamage;
    LastDamageTime = GetWorld() ? GetWorld()->GetTimeSeconds() : 0.0f;
    if (Health <= 0.0f)
    {
        // Respawn at the royal avenue start with refilled magazine.
        Health = MaxHealth;
        AmmoInMag = MagazineSize;
        ReserveAmmo = FMath::Max(ReserveAmmo, 90);
        bReloading = false;
        SetActorLocation(FVector(0.0f, -3200.0f, 180.0f), false, nullptr, ETeleportType::TeleportPhysics);
        if (Controller) { Controller->SetControlRotation(FRotator(0.0f, 90.0f, 0.0f)); }
    }
    return ActualDamage;
}
