#include "Core/LFGameState.h"
#include "Core/LFGameInstance.h"
#include "Kismet/GameplayStatics.h"
#include "Net/UnrealNetwork.h"

void ALFGameState::RegisterKill(bool bByPlayerTeam)
{
    if (bMatchEnded) { return; }
    if (bByPlayerTeam) { PlayerKills += 1; TeamScore += 100; }
    else { EnemyScore += 100; }
    if (TeamScore >= 1000) { EndMatch(true); }
    else if (EnemyScore >= 1000) { EndMatch(false); }
}

void ALFGameState::RegisterCapture(bool bByPlayerTeam)
{
    if (bMatchEnded) { return; }
    if (bByPlayerTeam) { PlayerCaptures += 1; TeamScore += 250; }
    else { EnemyScore += 250; }
    if (TeamScore >= 1000) { EndMatch(true); }
    else if (EnemyScore >= 1000) { EndMatch(false); }
}

void ALFGameState::EndMatch(bool bPlayerVictory)
{
    if (bMatchEnded) { return; }
    bMatchEnded = true;
    bVictory = bPlayerVictory;
    if (!bResultRecorded)
    {
        bResultRecorded = true;
        if (ULFGameInstance* GI = Cast<ULFGameInstance>(UGameplayStatics::GetGameInstance(this)))
        {
            GI->RecordMatchResult(PlayerKills, PlayerCaptures, TeamScore, bVictory);
        }
    }
}

FString ALFGameState::GetObjectiveText() const
{
    if (bMatchEnded)
    {
        return bVictory ? TEXT("النصر! سيطرت على مدينة التاج") : TEXT("سقطت المدينة... حاول مجدداً");
    }
    return FString::Printf(TEXT("سيطر على النقاط A وB وC — نقاطك %d / 1000"), TeamScore);
}

void ALFGameState::GetLifetimeReplicatedProps(TArray<FLifetimeProperty>& OutLifetimeProps) const
{
    Super::GetLifetimeReplicatedProps(OutLifetimeProps);
    DOREPLIFETIME(ALFGameState, AlivePlayers);
}
