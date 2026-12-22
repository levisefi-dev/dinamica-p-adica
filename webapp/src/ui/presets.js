async function readCatalog(fetchCatalog,url) {
  const response=await fetchCatalog(url);
  if(!response.ok) throw new Error("Catálogo no disponible");
  const catalog=await response.json();
  if(catalog.version!==1 || !Array.isArray(catalog.presets)) throw new Error("Catálogo no disponible");
  return catalog.presets;
}

export async function loadPresets(fetchCatalog=globalThis.fetch) {
  try {
    return await readCatalog(fetchCatalog,new URL("../../../shared/presets.json",import.meta.url));
  } catch {
    return readCatalog(fetchCatalog,new URL("../../presets.json",import.meta.url));
  }
}
