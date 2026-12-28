#pragma once
#include "CoreMinimal.h"
#include "GameFramework/SaveGame.h"
#include "LFProgressSave.generated.h"

// Persistent player progress (local save slot "CrownfallProgress").
UCLASS()
class LASTFRONTIER_API ULFProgressSave : public USaveGame
{
    GENERATED_BODY()
public:
    UPROPERTY(EditAnywhere, Category="Crownfall|Progress") int32 TotalKills = 0;
    UPROPERTY(EditAnywhere, Category="Crownfall|Progress") int32 TotalCaptures = 0;
    UPROPERTY(EditAnywhere, Category="Crownfall|Progress") int32 Victories = 0;
    UPROPERTY(EditAnywhere, Category="Crownfall|Progress") int32 BestScore = 0;
    UPROPERTY(EditAnywhere, Category="Crownfall|Progress") float LookSensitivity = 1.0f;
};
