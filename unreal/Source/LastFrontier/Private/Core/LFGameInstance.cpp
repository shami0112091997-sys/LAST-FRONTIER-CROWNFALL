#include "Core/LFGameInstance.h"
#include "Core/LFProgressSave.h"
#include "Kismet/GameplayStatics.h"

static const FString CrownfallSaveSlot = TEXT("CrownfallProgress");

void ULFGameInstance::Init()
{
    Super::Init();
    UE_LOG(LogTemp, Display, TEXT("CROWNFALL_BOOT_GAMEINSTANCE_INIT=M131"));
    if (UGameplayStatics::DoesSaveGameExist(CrownfallSaveSlot, 0))
    {
        Progress = Cast<ULFProgressSave>(UGameplayStatics::LoadGameFromSlot(CrownfallSaveSlot, 0));
    }
    if (!Progress)
    {
        Progress = Cast<ULFProgressSave>(UGameplayStatics::CreateSaveGameObject(ULFProgressSave::StaticClass()));
    }
}

void ULFGameInstance::SaveProgress()
{
    if (Progress)
    {
        UGameplayStatics::SaveGameToSlot(Progress, CrownfallSaveSlot, 0);
    }
}

void ULFGameInstance::RecordMatchResult(int32 Kills, int32 Captures, int32 Score, bool bVictory)
{
    if (!Progress) { return; }
    Progress->TotalKills += FMath::Max(0, Kills);
    Progress->TotalCaptures += FMath::Max(0, Captures);
    Progress->BestScore = FMath::Max(Progress->BestScore, Score);
    if (bVictory) { Progress->Victories += 1; }
    SaveProgress();
}
