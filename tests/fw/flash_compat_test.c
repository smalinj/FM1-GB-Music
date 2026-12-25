#include <stdio.h>
#include "../../firmware/hal/gb1_flash_compat.h"

static int fails;
#define CHECK(c) do { if (!(c)) { printf("FAIL line %d: %s\n", __LINE__, #c); fails++; } } while (0)

int main(void)
{
    CHECK(gb1_flash_supported(GB1_FLASH_PUYA_P25Q80));
    CHECK(gb1_flash_supported(GB1_FLASH_UC25HQ80));
    CHECK(gb1_flash_size_from_jedec(GB1_FLASH_PUYA_P25Q80) == 0x100000u);
    CHECK(gb1_flash_size_from_jedec(GB1_FLASH_UC25HQ80) == 0x100000u);
    CHECK(!gb1_flash_supported(0));
    CHECK(!gb1_flash_supported(0xFFFFFFu));
    CHECK(!gb1_flash_supported(0xEF4014u));
    CHECK(!gb1_flash_supported(0x856015u));
    CHECK(!gb1_flash_supported(0xB36015u));
    CHECK(gb1_flash_size_from_jedec(0xEF4014u) == 0);
    CHECK(gb1_flash_size_from_jedec(0xFFFFFFu) == 0);
    printf(fails ? "%d failed\n" : "flash compatibility: all checks passed\n", fails);
    return fails != 0;
}
