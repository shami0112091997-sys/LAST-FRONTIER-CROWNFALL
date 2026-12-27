#include "UI/LFHUD.h"
#include "Character/LFCharacter.h"
#include "Core/LFGameState.h"
#include "Core/LFGameInstance.h"
#include "Core/LFProgressSave.h"
#include "Enemy/LFEnemy.h"
#include "World/LFCapturePoint.h"
#include "Engine/Canvas.h"
#include "Engine/Engine.h"
#include "Engine/Font.h"
#include "Engine/World.h"
#include "EngineUtils.h"
#include "Kismet/GameplayStatics.h"

void ALFHUD::DrawHUD()
{
    Super::DrawHUD();
    if (!Canvas) { return; }
    const float CX = Canvas->ClipX * 0.5f;
    const float CY = Canvas->ClipY * 0.5f;
    const FLinearColor Gold(0.95f, 0.72f, 0.28f, 1.0f);
    const FLinearColor Phosphor(0.25f, 1.0f, 0.85f, 1.0f);

    ALFCharacter* Player = Cast<ALFCharacter>(UGameplayStatics::GetPlayerCharacter(this, 0));
    const bool bAiming = Player && Player->IsAiming();
    const float Gap = bAiming ? 4.0f : 10.0f;
    DrawLine(CX - Gap - 10.0f, CY, CX - Gap, CY, Gold, 2.0f);
    DrawLine(CX + Gap, CY, CX + Gap + 10.0f, CY, Gold, 2.0f);
    DrawLine(CX, CY - Gap - 10.0f, CX, CY - Gap, Gold, 2.0f);
    DrawLine(CX, CY + Gap, CX, CY + Gap + 10.0f, Gold, 2.0f);

    UFont* Font = GEngine ? GEngine->GetSmallFont() : nullptr;
    if (!Font) { return; }

    if (const UWorld* World = GetWorld())
    {
        const float Now = World->GetTimeSeconds();
        if (LastRefreshSeconds < 0.0f || Now - LastRefreshSeconds >= 0.25f)
        {
            CachedEnemies = 0; CachedAllies = 0;
            for (TActorIterator<ALFEnemy> It(GetWorld()); It; ++It)
            {
                if (It->IsAlly()) { CachedAllies += 1; } else { CachedEnemies += 1; }
            }
            bHasSeenEnemies |= (CachedEnemies > 0);
            LastRefreshSeconds = Now;
        }
    }

    ALFGameState* GS = Cast<ALFGameState>(UGameplayStatics::GetGameState(this));
    DrawText(TEXT("CROWNFALL — سقوط التاج | Unreal"), Gold, 32.0f, 24.0f, Font, 1.3f, false);
    if (GS)
    {
        DrawText(GS->GetObjectiveText(), FLinearColor::White, 32.0f, 56.0f, Font, 1.05f, false);
        DrawText(FString::Printf(TEXT("فريقك %d  |  العدو %d  |  قتلات %d  |  أعداء %d  حلفاء %d"),
            GS->TeamScore, GS->EnemyScore, GS->PlayerKills, CachedEnemies, CachedAllies),
            Phosphor, 32.0f, 84.0f, Font, 1.0f, false);
        if (GS->bMatchEnded)
        {
            DrawText(GS->bVictory ? TEXT("النصر!") : TEXT("الهزيمة"),
                GS->bVictory ? Gold : FLinearColor(1.0f, 0.3f, 0.25f, 1.0f),
                CX - 60.0f, CY - 120.0f, Font, 2.2f, false);
        }
    }

    // Capture points A/B/C status.
    float PointX = CX - 150.0f;
    for (TActorIterator<ALFCapturePoint> It(GetWorld()); It; ++It)
    {
        const FLinearColor C = It->GetOwnerTeam() == 1 ? Phosphor
            : (It->GetOwnerTeam() == 2 ? FLinearColor(1.0f, 0.3f, 0.25f, 1.0f) : FLinearColor::White);
        DrawText(FString::Printf(TEXT("%s %d%%"), *It->GetLabel(),
            FMath::RoundToInt(FMath::Abs(It->GetProgress()) * 100.0f)), C, PointX, 24.0f, Font, 1.2f, false);
        PointX += 110.0f;
    }

    if (Player)
    {
        // Health bar (bottom-left) and ammo (bottom-right).
        const float HP = FMath::Clamp(Player->GetHealth() / Player->GetMaxHealth(), 0.0f, 1.0f);
        DrawRect(FLinearColor(0.1f, 0.1f, 0.12f, 0.8f), 32.0f, Canvas->ClipY - 64.0f, 260.0f, 18.0f);
        DrawRect(HP > 0.3f ? Phosphor : FLinearColor(1.0f, 0.3f, 0.25f, 1.0f),
            32.0f, Canvas->ClipY - 64.0f, 260.0f * HP, 18.0f);
        DrawText(FString::Printf(TEXT("الصحة %d"), FMath::RoundToInt(Player->GetHealth())),
            FLinearColor::White, 32.0f, Canvas->ClipY - 92.0f, Font, 1.0f, false);
        DrawText(Player->IsReloading() ? TEXT("جارٍ إعادة التعبئة...")
            : FString::Printf(TEXT("الذخيرة %d / %d"), Player->GetAmmoInMag(), Player->GetReserveAmmo()),
            Gold, Canvas->ClipX - 240.0f, Canvas->ClipY - 64.0f, Font, 1.35f, false);
    }

    if (ULFGameInstance* GI = Cast<ULFGameInstance>(UGameplayStatics::GetGameInstance(this)))
    {
        if (ULFProgressSave* P = GI->GetProgress())
        {
            DrawText(FString::Printf(TEXT("تقدمك المحفوظ: قتلات %d | سيطرات %d | انتصارات %d | أفضل نتيجة %d"),
                P->TotalKills, P->TotalCaptures, P->Victories, P->BestScore),
                FLinearColor(0.72f, 0.82f, 0.88f, 1.0f), 32.0f, Canvas->ClipY - 34.0f, Font, 0.9f, false);
        }
    }
    if (bHasSeenEnemies && CachedEnemies == 0 && GS && !GS->bMatchEnded)
    {
        DrawText(TEXT("طُهّر الحي الملكي — سيطر على النقاط لإنهاء المباراة"), Gold, CX - 220.0f, CY - 90.0f, Font, 1.2f, false);
    }
}
