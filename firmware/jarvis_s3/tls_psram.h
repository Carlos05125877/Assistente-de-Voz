#pragma once
// TLS (Netlify + Groq ao mesmo tempo) na PSRAM: cada sessao pede ~40 KB e a RAM interna
// nao comporta duas junto com o AFE e o player de musica (dava "Netlify inacessivel").
#include <esp_heap_caps.h>
#include "mbedtls/platform.h"

inline void* tlsCalloc(size_t n, size_t size) {
  void* p = heap_caps_calloc(n, size, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
  return p ? p : heap_caps_calloc(n, size, MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
}
inline void tlsFree(void* p) { heap_caps_free(p); }
inline void tlsUsePsram() { mbedtls_platform_set_calloc_free(tlsCalloc, tlsFree); }
