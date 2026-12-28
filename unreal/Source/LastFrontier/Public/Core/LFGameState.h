#pragma once
#include "CoreMinimal.h"
#include "GameFramework/GameStateBase.h"
#include "LFGameState.generated.h"

// Match state: domination score, kills, captures, objective text (Arabic HUD).
UCLASS()
class LASTFRONTIER_API ALFGameState : public AGameStateBase
{
    GENERATED_BODY()
public:
    UPROPERTY(Replicated, BlueprintReadOnly, Category="Crownfall|Match") int32 AlivePlayers = 0;
    UPROPERTY(BlueprintReadOnly, Category="Crownfall|Match") int32 PlayerKills = 0;
    UPROPERTY(BlueprintReadOnly, Category="Crownfall|Match") int32 PlayerCaptures = 0;
    UPROPERTY(BlueprintReadOnly, Category="Crownfall|Match") int32 TeamScore = 0;
    UPROPERTY(BlueprintReadOnly, Category="Crownfall|Match") int32 EnemyScore = 0;
    UPROPERTY(BlueprintReadOnly, Category="Crownfall|Match") int32 OwnedPoints = 0;
    UPROPERTY(BlueprintReadOnly, Category="Crownfall|Match") bool bMatchEnded = false;
    UPROPERTY(BlueprintReadOnly, Category="Crownfall|Match") bool bVictory = false;

    void RegisterKill(bool bByPlayerTeam);
    void RegisterCapture(bool bByPlayerTeam);
    void SetOwnedPoints(int32 Count) { OwnedPoints = Count; }
    void EndMatch(bool bPlayerVictory);
    FString GetObjectiveText() const;
    virtual void GetLifetimeReplicatedProps(TArray<FLifetimeProperty>& OutLifetimeProps) const override;
private:
    bool bResultRecorded = false;
};
