from pathlib import Path
import numpy as np
import json

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[2]/'public/assets/arena3d'
OUT.mkdir(exist_ok=True,parents=True)


def save(name, vertices, colors, bones, scale, clips=None):
    # 10 bytes per vertex: signed xyz, RGB and a rigid bone index.
    xyz = np.round(vertices * scale)
    assert np.abs(xyz).max() < 32767
    raw = np.hstack([xyz.astype('<i2').view('u1'), (colors*255).clip(0,255).astype('u1'),
                     np.asarray(bones, 'u1').reshape(-1,1)])
    unique, indices = np.unique(raw,axis=0,return_inverse=True)
    assert len(unique) < 65535
    header = json.dumps(dict(vertices=len(unique),count=len(vertices),scale=scale,
                             clips=clips or {}),separators=(',',':')).encode()
    with open(OUT/(name+'.bin'),'wb') as file:
        file.write(len(header).to_bytes(4,'little'))
        file.write(header)
        file.write(unique.tobytes())
        file.write(indices.astype('<u2').tobytes())
