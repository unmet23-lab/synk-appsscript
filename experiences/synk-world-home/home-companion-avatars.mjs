import {createHomeMaterials} from './home-scene-materials.mjs';
import {createNoyaHomeAvatar} from './home-noya-avatar.mjs';
import {createYuzuHomeAvatar} from './home-yuzu-avatar.mjs';

/** Canon-referenced, individually authored 3D companions and the room kit.
 * The approved 4K masters remain the visual source of truth; this runtime
 * reconstruction is not a replacement master. Each model owns its resources.
 */
export function createHomeCompanions({low=false,grounded=false,onInvalidate=()=>{}}={}){
  const kit=createHomeMaterials();
  const noya=createNoyaHomeAvatar({low,grounded,onInvalidate});
  const yuzu=createYuzuHomeAvatar({low,grounded,onInvalidate});
  let disposed=false;
  return {noya,yuzu,materials:kit,
    setQuality(level){noya.setQuality(level);yuzu.setQuality(level);},
    dispose(){if(disposed)return;disposed=true;noya.dispose();yuzu.dispose();kit.dispose();}
  };
}
