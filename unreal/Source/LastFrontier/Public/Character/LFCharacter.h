#pragma once
#include "CoreMinimal.h"
#include "GameFramework/Character.h"
#include "LFCharacter.generated.h"

class UCameraComponent;
class USpringArmComponent;
class UStaticMeshComponent;

// First-person player: walk/sprint/crouch/slide/jump, rifle with ADS,
// magazine + reserve ammo, reload, recoil/spread, health regen, respawn.
UCLASS()
class LASTFRONTIER_API ALFCharacter : public ACharacter
{
    GENERATED_BODY()
public:
    ALFCharacter();
    virtual void Tick(float DeltaSeconds) override;
    virtual void SetupPlayerInputComponent(class UInputComponent* PlayerInputComponent) override;
    virtual float TakeDamage(float DamageAmount, struct FDamageEvent const& DamageEvent, class AController* EventInstigator, AActor* DamageCauser) override;

    UFUNCTION(BlueprintPure, Category="Crownfall|Player") float GetHealth() const { return Health; }
    UFUNCTION(BlueprintPure, Category="Crownfall|Player") float GetMaxHealth() const { return MaxHealth; }
    UFUNCTION(BlueprintPure, Category="Crownfall|Weapon") int32 GetAmmoInMag() const { return AmmoInMag; }
    UFUNCTION(BlueprintPure, Category="Crownfall|Weapon") int32 GetReserveAmmo() const { return ReserveAmmo; }
    UFUNCTION(BlueprintPure, Category="Crownfall|Weapon") bool IsReloading() const { return bReloading; }
    UFUNCTION(BlueprintPure, Category="Crownfall|Weapon") bool IsAiming() const { return bAiming; }
protected:
    virtual void BeginPlay() override;
private:
    UPROPERTY(VisibleAnywhere, Category="Crownfall|Camera") TObjectPtr<USpringArmComponent> CameraBoom;
    UPROPERTY(VisibleAnywhere, Category="Crownfall|Camera") TObjectPtr<UCameraComponent> FollowCamera;
    UPROPERTY(VisibleAnywhere, Category="Crownfall|Visual") TObjectPtr<UStaticMeshComponent> PlayerBody;
    UPROPERTY(VisibleAnywhere, Category="Crownfall|Visual") TObjectPtr<UStaticMeshComponent> RifleBody;

    UPROPERTY(EditDefaultsOnly, Category="Crownfall|Combat") float MaxHealth = 100.0f;
    UPROPERTY(EditDefaultsOnly, Category="Crownfall|Combat") float FireDamage = 34.0f;
    UPROPERTY(EditDefaultsOnly, Category="Crownfall|Combat") float HeadshotMultiplier = 2.0f;
    UPROPERTY(EditDefaultsOnly, Category="Crownfall|Combat") float FireRange = 14000.0f;
    UPROPERTY(EditDefaultsOnly, Category="Crownfall|Weapon") int32 MagazineSize = 30;
    UPROPERTY(EditDefaultsOnly, Category="Crownfall|Weapon") float FireInterval = 0.11f;
    UPROPERTY(EditDefaultsOnly, Category="Crownfall|Weapon") float ReloadSeconds = 1.9f;
    UPROPERTY(EditDefaultsOnly, Category="Crownfall|Move") float WalkSpeed = 540.0f;
    UPROPERTY(EditDefaultsOnly, Category="Crownfall|Move") float SprintSpeed = 820.0f;
    UPROPERTY(EditDefaultsOnly, Category="Crownfall|Move") float CrouchSpeed = 280.0f;

    float Health = 100.0f;
    float LastDamageTime = -100.0f;
    int32 AmmoInMag = 30;
    int32 ReserveAmmo = 180;
    bool bReloading = false;
    bool bAiming = false;
    bool bTriggerHeld = false;
    bool bSprintHeld = false;
    bool bSliding = false;
    float SlideTimeLeft = 0.0f;
    float FireCooldown = 0.0f;
    FVector SlideDirection = FVector::ZeroVector;

    void MoveForward(float Value);
    void MoveRight(float Value);
    void Turn(float Value);
    void LookUp(float Value);
    void FirePressed();
    void FireReleased();
    void FireOnce();
    void StartReload();
    void FinishReload();
    void AimPressed();
    void AimReleased();
    void SprintPressed();
    void SprintReleased();
    void CrouchPressed();
    void CrouchReleased();
    void TouchPressed(ETouchIndex::Type FingerIndex, FVector Location);
    FTimerHandle ReloadTimer;
};
