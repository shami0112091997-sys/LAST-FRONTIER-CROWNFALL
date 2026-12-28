#pragma once
#include "CoreMinimal.h"
#include "GameFramework/Character.h"
#include "LFEnemy.generated.h"

class UStaticMeshComponent;

// Combat AI used for both enemies and allies (bAlly).
// States: patrol -> chase (seen/heard) -> shoot at range -> seek cover when hurt.
// Allies follow the player and engage the player's nearest enemy.
UCLASS()
class LASTFRONTIER_API ALFEnemy : public ACharacter
{
    GENERATED_BODY()
public:
    ALFEnemy();
    virtual void Tick(float DeltaSeconds) override;
    virtual float TakeDamage(float DamageAmount, struct FDamageEvent const& DamageEvent, class AController* EventInstigator, AActor* DamageCauser) override;
    void SetAlly(bool bInAlly);
    bool IsAlly() const { return bAlly; }
    float GetHealth() const { return Health; }
protected:
    virtual void BeginPlay() override;
private:
    UPROPERTY(VisibleAnywhere, Category="Crownfall|AI") TObjectPtr<UStaticMeshComponent> ArmorBody;
    UPROPERTY(VisibleAnywhere, Category="Crownfall|AI") TObjectPtr<UStaticMeshComponent> RifleBody;
    UPROPERTY(EditDefaultsOnly, Category="Crownfall|AI") float MaxHealth = 100.0f;
    UPROPERTY(EditDefaultsOnly, Category="Crownfall|AI") float ChaseSpeed = 430.0f;
    UPROPERTY(EditDefaultsOnly, Category="Crownfall|AI") float SightRange = 5200.0f;
    UPROPERTY(EditDefaultsOnly, Category="Crownfall|AI") float ShootRange = 3400.0f;
    UPROPERTY(EditDefaultsOnly, Category="Crownfall|AI") float ShootDamage = 9.0f;
    UPROPERTY(EditDefaultsOnly, Category="Crownfall|AI") float MeleeRange = 170.0f;
    UPROPERTY(EditDefaultsOnly, Category="Crownfall|AI") float MeleeDamage = 14.0f;

    bool bAlly = false;
    float Health = 100.0f;
    float FireCooldown = 0.0f;
    float ThinkTimer = 0.0f;
    float StrafeSign = 1.0f;
    FVector HomeLocation = FVector::ZeroVector;
    FVector PatrolTarget = FVector::ZeroVector;
    FVector LastKnownTarget = FVector::ZeroVector;
    bool bHasLastKnown = false;
    TWeakObjectPtr<AActor> CurrentTarget;

    AActor* FindTarget() const;
    bool HasLineOfSight(AActor* Target) const;
    void MoveToward(const FVector& Goal, float Scale = 1.0f);
    void ShootAt(AActor* Target);
};
