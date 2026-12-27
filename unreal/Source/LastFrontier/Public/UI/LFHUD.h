#pragma once
#include "CoreMinimal.h"
#include "GameFramework/HUD.h"
#include "LFHUD.generated.h"

// Arabic HUD drawn with Canvas (no UMG assets needed to play).
// Note: Arabic glyphs need a font with Arabic support assigned in the
// editor for perfect shaping; text is stored as Arabic regardless.
UCLASS()
class LASTFRONTIER_API ALFHUD : public AHUD
{
    GENERATED_BODY()
public:
    virtual void DrawHUD() override;
private:
    float LastRefreshSeconds = -1.0f;
    int32 CachedEnemies = 0;
    int32 CachedAllies = 0;
    bool bHasSeenEnemies = false;
};
