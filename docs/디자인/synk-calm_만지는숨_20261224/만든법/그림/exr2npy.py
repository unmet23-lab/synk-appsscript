import sys,numpy as np
import OpenImageIO as oiio
for f in sys.argv[sys.argv.index('--')+1:]:
    i=oiio.ImageInput.open(f); s=i.spec(); a=i.read_image(oiio.FLOAT); a=np.asarray(a).reshape(s.height,s.width,s.nchannels); print(f[-14:],a.shape,s.channelnames,a.reshape(-1,s.nchannels).min(0),a.reshape(-1,s.nchannels).max(0)); np.save(f[:-4]+'.npy',a); i.close()
