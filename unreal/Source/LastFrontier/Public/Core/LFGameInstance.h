#pragma once
#include "CoreMinimal.h"
#include "Engine/GameInstance.h"
#include "LFGameInstance.generated.h"

class ULFProgressSave;

UCLASS()
class LASTFRONTIER_API ULFGameInstance : public UGameInstance
{
    GENERATED_BODY()
public:
    virtual void Init() override;
    ULFProgressSave* GetProgress() const { return Progress; }
    void SaveProgress();
    void RecordMatchResult(int32 Kills, int32 Captures, int32 Score, bool bVictory);
private:
    UPROPERTY() TObjectPtr<ULFProgressSave> Progress;
};
