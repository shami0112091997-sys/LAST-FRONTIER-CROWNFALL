#pragma once
#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "LFCapturePoint.generated.h"

class UStaticMeshComponent;
class UPointLightComponent;

// Domination point (A/B/C): stand inside the radius to capture it.
UCLASS()
class LASTFRONTIER_API ALFCapturePoint : public AActor
{
    GENERATED_BODY()
public:
    ALFCapturePoint();
    virtual void Tick(float DeltaSeconds) override;
    void InitPoint(const FString& InLabel);
    FString GetLabel() const { return Label; }
    float GetProgress() const { return Progress; } // -1 enemy .. +1 player
    int32 GetOwnerTeam() const { return OwnerTeam; } // 0 none, 1 player, 2 enemy
private:
    UPROPERTY(VisibleAnywhere) TObjectPtr<UStaticMeshComponent> Beacon;
    UPROPERTY(VisibleAnywhere) TObjectPtr<UPointLightComponent> BeaconLight;
    FString Label = TEXT("A");
    float Progress = 0.0f;
    int32 OwnerTeam = 0;
    float ScoreTimer = 0.0f;
};
