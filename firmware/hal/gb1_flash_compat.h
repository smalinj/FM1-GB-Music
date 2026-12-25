#pragma once
#include <stdint.h>

#define GB1_FLASH_STOCK_SIZE 0x100000u
#define GB1_FLASH_PUYA_P25Q80 0x856014u
#define GB1_FLASH_UC25HQ80 0xB36014u

static inline uint32_t gb1_flash_size_from_jedec(uint32_t id)
{
    return id == GB1_FLASH_PUYA_P25Q80 || id == GB1_FLASH_UC25HQ80 ? GB1_FLASH_STOCK_SIZE : 0;
}

static inline int gb1_flash_supported(uint32_t id)
{
    return gb1_flash_size_from_jedec(id) == GB1_FLASH_STOCK_SIZE;
}
