#!/usr/bin/env python3
"""
Extract runtime assets and Unity scene/prefab layout data from _source/
into img/, snd/, fonts/, and data/scene_data.json.
"""

import glob
import json
import math
import os
import re
import shutil
import struct
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SOURCE_ASSETS = os.path.join(ROOT, '_source', 'Assets')
IMG_DIR = os.path.join(ROOT, 'img')
SND_DIR = os.path.join(ROOT, 'snd')
FONTS_DIR = os.path.join(ROOT, 'fonts')
DATA_DIR = os.path.join(ROOT, 'data')
SCENE_DATA_PATH = os.path.join(DATA_DIR, 'scene_data.json')

# ---------------------------------------------------------------------------
# Math helpers (Unity left-handed coordinate system: X right, Y up, Z forward)
# ---------------------------------------------------------------------------

def clean_num(v, ndigits=5):
    if abs(v) < 1e-7:
        return 0.0
    r = round(float(v), ndigits)
    if r == 0.0:
        return 0.0
    return r

def clean_vec(vec, ndigits=5):
    return [clean_num(c, ndigits) for c in vec]

def quat_to_mat3(q):
    x, y, z, w = q
    n = math.sqrt(x*x + y*y + z*z + w*w)
    if n > 1e-12:
        x, y, z, w = x/n, y/n, z/n, w/n
    return [
        [1 - 2*(y*y + z*z), 2*(x*y - z*w),     2*(x*z + y*w)],
        [2*(x*y + z*w),     1 - 2*(x*x + z*z), 2*(y*z - x*w)],
        [2*(x*z - y*w),     2*(y*z + x*w),     1 - 2*(x*x + y*y)],
    ]

def trs_mat4(p, q, s):
    R = quat_to_mat3(q)
    return [
        [R[0][0]*s[0], R[0][1]*s[1], R[0][2]*s[2], p[0]],
        [R[1][0]*s[0], R[1][1]*s[1], R[1][2]*s[2], p[1]],
        [R[2][0]*s[0], R[2][1]*s[1], R[2][2]*s[2], p[2]],
        [0.0,          0.0,          0.0,          1.0],
    ]

def mat4_identity():
    return [
        [1.0, 0.0, 0.0, 0.0],
        [0.0, 1.0, 0.0, 0.0],
        [0.0, 0.0, 1.0, 0.0],
        [0.0, 0.0, 0.0, 1.0],
    ]

def mat4_mul(A, B):
    return [
        [sum(A[i][k] * B[k][j] for k in range(4)) for j in range(4)]
        for i in range(4)
    ]

def mat4_transform_point(M, pt):
    return [
        M[0][0]*pt[0] + M[0][1]*pt[1] + M[0][2]*pt[2] + M[0][3],
        M[1][0]*pt[0] + M[1][1]*pt[1] + M[1][2]*pt[2] + M[1][3],
        M[2][0]*pt[0] + M[2][1]*pt[1] + M[2][2]*pt[2] + M[2][3],
    ]

def mat3_to_unity_euler_deg(R):
    """Decompose 3x3 rotation matrix R = Ry(ry) * Rx(rx) * Rz(rz) to degrees [rx, ry, rz]."""
    sin_x = max(-1.0, min(1.0, -R[1][2]))
    rx = math.asin(sin_x)
    cos_x = math.cos(rx)
    if abs(cos_x) > 1e-6:
        ry = math.atan2(R[0][2], R[2][2])
        rz = math.atan2(R[1][0], R[1][1])
    else:
        ry = math.atan2(-R[2][0], R[0][0])
        rz = 0.0
    return [math.degrees(rx), math.degrees(ry), math.degrees(rz)]

def unity_euler_deg_to_mat3(euler):
    rx, ry, rz = [math.radians(a) for a in euler]
    cx, sx = math.cos(rx), math.sin(rx)
    cy, sy = math.cos(ry), math.sin(ry)
    cz, sz = math.cos(rz), math.sin(rz)
    return [
        [cy*cz + sy*sx*sz, -cy*sz + sy*sx*cz, sy*cx],
        [cx*sz,            cx*cz,             -sx],
        [-sy*cz + cy*sx*sz, sy*sz + cy*sx*cz, cy*cx],
    ]

def quat_to_unity_euler_deg(q):
    return mat3_to_unity_euler_deg(quat_to_mat3(q))

def cross3(a, b):
    return [
        a[1]*b[2] - a[2]*b[1],
        a[2]*b[0] - a[0]*b[2],
        a[0]*b[1] - a[1]*b[0],
    ]

def decompose_sprite_world_matrix(M, sign_x=1.0, sign_y=1.0):
    """
    Decompose a 4x4 world transform for a 2D sprite lying in its local XY plane
    (local z=0) into exact (pos, eulerDeg, scale) such that
    Ry*Rx*Rz * diag(sx, sy, 1) reproduces columns U=M[:,0] and V=M[:,1].
    Handles non-uniform parent scale + child rotation (e.g., Stands billboards)
    and negative flips (e.g., Ground (1), Sitters).
    """
    pos = [M[0][3], M[1][3], M[2][3]]
    U = [M[0][0], M[1][0], M[2][0]]
    V = [M[0][1], M[1][1], M[2][1]]
    u_len = math.sqrt(U[0]*U[0] + U[1]*U[1] + U[2]*U[2])
    v_len = math.sqrt(V[0]*V[0] + V[1]*V[1] + V[2]*V[2])

    sx = (-u_len) if sign_x < 0 else u_len
    sy = (-v_len) if sign_y < 0 else v_len

    if u_len < 1e-9 or v_len < 1e-9:
        return clean_vec(pos), [0.0, 0.0, 0.0], clean_vec([sx, sy, 1.0])

    r0 = [c / sx for c in U]
    r1 = [c / sy for c in V]
    dot_uv = r0[0]*r1[0] + r0[1]*r1[1] + r0[2]*r1[2]
    if abs(dot_uv) > 1e-3:
        # Orthogonalize r1 if minor shear exists
        r1 = [r1[i] - dot_uv * r0[i] for i in range(3)]
        n1 = math.sqrt(sum(c*c for c in r1))
        r1 = [c / n1 for c in r1]
    r2 = cross3(r0, r1)
    R = [
        [r0[0], r1[0], r2[0]],
        [r0[1], r1[1], r2[1]],
        [r0[2], r1[2], r2[2]],
    ]
    euler = mat3_to_unity_euler_deg(R)

    # Round-trip verify
    R_chk = unity_euler_deg_to_mat3(euler)
    err = max(
        abs(R_chk[i][0]*sx - U[i]) + abs(R_chk[i][1]*sy - V[i])
        for i in range(3)
    )
    if err > 1e-2:
        raise RuntimeError(f"Transform decomposition mismatch (err={err}): U={U}, V={V}, euler={euler}")

    return clean_vec(pos), clean_vec(euler), clean_vec([sx, sy, 1.0])


# ---------------------------------------------------------------------------
# Unity YAML parser
# ---------------------------------------------------------------------------

def build_guid_map():
    guid_map = {}
    for meta in glob.glob(os.path.join(SOURCE_ASSETS, '**', '*.meta'), recursive=True):
        with open(meta, 'r', errors='ignore') as f:
            for line in f:
                if line.startswith('guid:'):
                    guid_map[line.split()[1].strip()] = os.path.relpath(meta[:-5], SOURCE_ASSETS).replace('\\', '/')
                    break
    return guid_map

def parse_float(s):
    s = s.strip()
    if s.startswith('.'):
        s = '0' + s
    elif s.startswith('-.'):
        s = '-0.' + s[2:]
    return float(s)

def parse_inline_dict(s):
    out = {}
    for m in re.finditer(r'(\w+):\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)', s):
        out[m.group(1)] = parse_float(m.group(2))
    return out

def parse_ref(s):
    """Parse {fileID: 123, guid: abc, type: 3} -> (fileID, guid_or_None)."""
    m_fid = re.search(r'fileID:\s*(-?\d+)', s)
    m_guid = re.search(r'guid:\s*([0-9a-fA-F]+)', s)
    fid = int(m_fid.group(1)) if m_fid else 0
    guid = m_guid.group(1) if m_guid else None
    return fid, guid

class UnityDocSet:
    """Parsed Unity YAML scene or prefab with GameObject/Transform/Component lookup."""

    def __init__(self, path, guid_map):
        self.path = path
        self.guid_map = guid_map
        self.docs = {}       # fileID -> (class_id, body_str)
        self.gos = {}        # go_id -> dict
        self.transforms = {} # tf_id -> dict
        self.srs = {}        # sr_id -> dict
        self.boxes = {}      # box_id -> dict
        self.cameras = {}    # cam_id -> dict
        self.mbs = {}        # mb_id -> dict
        self.prefabs = {}    # pi_id -> dict
        self._parse_file(path)

    def _parse_file(self, path):
        with open(path, 'r', encoding='utf-8', errors='ignore') as f:
            text = f.read()
        parts = re.split(r'^--- !u!(\d+) &(-?\d+)(?: stripped)?\s*$', text, flags=re.M)
        for i in range(1, len(parts), 3):
            cid = int(parts[i])
            fid = int(parts[i+1])
            body = parts[i+2]
            self.docs[fid] = (cid, body)
            if cid == 1:
                self._parse_go(fid, body)
            elif cid == 4:
                self._parse_tf(fid, body)
            elif cid == 212:
                self._parse_sr(fid, body)
            elif cid == 61:
                self._parse_box(fid, body)
            elif cid == 20:
                self._parse_camera(fid, body)
            elif cid == 114:
                self._parse_mb(fid, body)
            elif cid == 1001:
                self._parse_prefab_inst(fid, body)

    def _parse_go(self, fid, body):
        m_name = re.search(r'^  m_Name:\s*(.*)$', body, flags=re.M)
        m_active = re.search(r'^  m_IsActive:\s*(\d+)', body, flags=re.M)
        comps = []
        for m in re.finditer(r'^\s*-\s*(\d+):\s*\{fileID:\s*(-?\d+)\}', body, flags=re.M):
            comps.append((int(m.group(1)), int(m.group(2))))
        self.gos[fid] = {
            'id': fid,
            'name': m_name.group(1).strip() if m_name else '',
            'active': (int(m_active.group(1)) != 0) if m_active else True,
            'components': comps,
            'stripped': m_name is None,
        }

    def _parse_tf(self, fid, body):
        m_go = re.search(r'm_GameObject:\s*\{fileID:\s*(-?\d+)', body)
        m_pos = re.search(r'm_LocalPosition:\s*(\{[^}]+\})', body)
        m_rot = re.search(r'm_LocalRotation:\s*(\{[^}]+\})', body)
        m_scl = re.search(r'm_LocalScale:\s*(\{[^}]+\})', body)
        m_fa = re.search(r'm_Father:\s*\{fileID:\s*(-?\d+)', body)
        children = []
        if 'm_Children:' in body:
            cblk = body.split('m_Children:')[1].split('m_Father:')[0]
            children = [int(x) for x in re.findall(r'-\s*\{fileID:\s*(-?\d+)\}', cblk)]
        pd = parse_inline_dict(m_pos.group(1)) if m_pos else {'x': 0.0, 'y': 0.0, 'z': 0.0}
        rd = parse_inline_dict(m_rot.group(1)) if m_rot else {'x': 0.0, 'y': 0.0, 'z': 0.0, 'w': 1.0}
        sd = parse_inline_dict(m_scl.group(1)) if m_scl else {'x': 1.0, 'y': 1.0, 'z': 1.0}
        self.transforms[fid] = {
            'id': fid,
            'go': int(m_go.group(1)) if m_go else 0,
            'pos': [pd.get('x', 0.0), pd.get('y', 0.0), pd.get('z', 0.0)],
            'rot': [rd.get('x', 0.0), rd.get('y', 0.0), rd.get('z', 0.0), rd.get('w', 1.0)],
            'scale': [sd.get('x', 1.0), sd.get('y', 1.0), sd.get('z', 1.0)],
            'children': children,
            'father': int(m_fa.group(1)) if m_fa else 0,
            'stripped': m_pos is None,
        }

    def _parse_sr(self, fid, body):
        m_go = re.search(r'm_GameObject:\s*\{fileID:\s*(-?\d+)', body)
        m_en = re.search(r'm_Enabled:\s*(\d+)', body)
        m_ord = re.search(r'm_SortingOrder:\s*(-?\d+)', body)
        m_sp = re.search(r'm_Sprite:\s*(\{[^}]+\})', body)
        m_col = re.search(r'm_Color:\s*(\{[^}]+\})', body)
        sp_asset = None
        if m_sp:
            _, guid = parse_ref(m_sp.group(1))
            if guid:
                sp_asset = self.guid_map.get(guid)
        cd = parse_inline_dict(m_col.group(1)) if m_col else {'r': 1.0, 'g': 1.0, 'b': 1.0, 'a': 1.0}
        self.srs[fid] = {
            'id': fid,
            'go': int(m_go.group(1)) if m_go else 0,
            'enabled': (int(m_en.group(1)) != 0) if m_en else True,
            'order': int(m_ord.group(1)) if m_ord else 0,
            'sprite_asset': sp_asset,
            'color': [cd.get('r', 1.0), cd.get('g', 1.0), cd.get('b', 1.0), cd.get('a', 1.0)],
        }

    def _parse_box(self, fid, body):
        m_go = re.search(r'm_GameObject:\s*\{fileID:\s*(-?\d+)', body)
        m_off = re.search(r'm_Offset:\s*(\{[^}]+\})', body)
        m_sz = re.search(r'm_Size:\s*(\{[^}]+\})', body)
        od = parse_inline_dict(m_off.group(1)) if m_off else {'x': 0.0, 'y': 0.0}
        sd = parse_inline_dict(m_sz.group(1)) if m_sz else {'x': 1.0, 'y': 1.0}
        self.boxes[fid] = {
            'id': fid,
            'go': int(m_go.group(1)) if m_go else 0,
            'offset': [od.get('x', 0.0), od.get('y', 0.0)],
            'size': [sd.get('x', 1.0), sd.get('y', 1.0)],
        }

    def _parse_camera(self, fid, body):
        m_go = re.search(r'm_GameObject:\s*\{fileID:\s*(-?\d+)', body)
        m_fov = re.search(r'field of view:\s*([-+]?(?:\d+\.?\d*|\.\d+))', body)
        m_near = re.search(r'near clip plane:\s*([-+]?(?:\d+\.?\d*|\.\d+))', body)
        m_far = re.search(r'far clip plane:\s*([-+]?(?:\d+\.?\d*|\.\d+))', body)
        self.cameras[fid] = {
            'id': fid,
            'go': int(m_go.group(1)) if m_go else 0,
            'fov': parse_float(m_fov.group(1)) if m_fov else 80.0,
            'near': parse_float(m_near.group(1)) if m_near else 0.3,
            'far': parse_float(m_far.group(1)) if m_far else 2000.0,
        }

    def _parse_mb(self, fid, body):
        m_go = re.search(r'm_GameObject:\s*\{fileID:\s*(-?\d+)', body)
        m_sc = re.search(r'm_Script:\s*(\{[^}]+\})', body)
        script_asset = None
        if m_sc:
            _, guid = parse_ref(m_sc.group(1))
            if guid:
                script_asset = self.guid_map.get(guid)
        fields_text = body.split('m_EditorClassIdentifier:')[1] if 'm_EditorClassIdentifier:' in body else ''
        self.mbs[fid] = {
            'id': fid,
            'go': int(m_go.group(1)) if m_go else 0,
            'script': script_asset,
            'fields_text': fields_text,
            'body': body,
        }

    def _parse_prefab_inst(self, fid, body):
        m_pp = re.search(r'm_ParentPrefab:\s*(\{[^}]+\})', body)
        m_tp = re.search(r'm_TransformParent:\s*\{fileID:\s*(-?\d+)', body)
        prefab_asset = None
        if m_pp:
            _, guid = parse_ref(m_pp.group(1))
            if guid:
                prefab_asset = self.guid_map.get(guid)
        mods = []
        # Parse m_Modifications entries
        if 'm_Modifications:' in body:
            mblk = body.split('m_Modifications:')[1].split('m_RemovedComponents:')[0]
            entries = re.split(r'\n\s*-\s*target:', mblk)
            for ent in entries[1:]:
                ent = 'target:' + ent
                m_tgt = re.search(r'target:\s*(\{[^}]+\})', ent)
                m_prop = re.search(r'propertyPath:\s*(.+)', ent)
                m_val = re.search(r'value:\s*(.*)', ent)
                m_obj = re.search(r'objectReference:\s*(\{[^}]+\})', ent)
                if m_tgt and m_prop:
                    t_fid, t_guid = parse_ref(m_tgt.group(1))
                    mods.append({
                        'target_fid': t_fid,
                        'target_guid': t_guid,
                        'propertyPath': m_prop.group(1).strip(),
                        'value': m_val.group(1).strip() if m_val else '',
                        'objectReference': parse_ref(m_obj.group(1)) if m_obj else (0, None),
                    })
        self.prefabs[fid] = {
            'id': fid,
            'prefab_asset': prefab_asset,
            'parent_tf': int(m_tp.group(1)) if m_tp else 0,
            'mods': mods,
        }

    def apply_modifications(self, mods):
        """Apply PrefabInstance modifications to this prefab's parsed transforms/GOs."""
        for mod in mods:
            fid = mod['target_fid']
            pp = mod['propertyPath']
            val = mod['value']
            if fid in self.transforms:
                tf = self.transforms[fid]
                if pp == 'm_LocalPosition.x': tf['pos'][0] = parse_float(val)
                elif pp == 'm_LocalPosition.y': tf['pos'][1] = parse_float(val)
                elif pp == 'm_LocalPosition.z': tf['pos'][2] = parse_float(val)
                elif pp == 'm_LocalRotation.x': tf['rot'][0] = parse_float(val)
                elif pp == 'm_LocalRotation.y': tf['rot'][1] = parse_float(val)
                elif pp == 'm_LocalRotation.z': tf['rot'][2] = parse_float(val)
                elif pp == 'm_LocalRotation.w': tf['rot'][3] = parse_float(val)
                elif pp == 'm_LocalScale.x': tf['scale'][0] = parse_float(val)
                elif pp == 'm_LocalScale.y': tf['scale'][1] = parse_float(val)
                elif pp == 'm_LocalScale.z': tf['scale'][2] = parse_float(val)
            if fid in self.gos:
                if pp == 'm_IsActive':
                    self.gos[fid]['active'] = (int(float(val)) != 0)
                elif pp == 'm_Name':
                    self.gos[fid]['name'] = val

    def get_go_transform(self, go_id):
        for cid, comp_id in self.gos[go_id]['components']:
            if cid == 4 and comp_id in self.transforms:
                return self.transforms[comp_id]
        return None

    def get_go_component(self, go_id, class_id):
        res = []
        for cid, comp_id in self.gos[go_id]['components']:
            if cid == class_id:
                res.append(comp_id)
        return res

    def find_go_by_name(self, name, parent_tf=None):
        matches = []
        for go_id, go in self.gos.items():
            if go['stripped']:
                continue
            if go['name'] == name:
                if parent_tf is None:
                    matches.append(go_id)
                else:
                    tf = self.get_go_transform(go_id)
                    if tf and tf['father'] == parent_tf:
                        matches.append(go_id)
        return matches

    def world_matrix_and_signs(self, tf_id):
        """Return (M_world, sign_x, sign_y) for transform tf_id."""
        chain = []
        cur = tf_id
        while cur and cur in self.transforms and not self.transforms[cur]['stripped']:
            chain.append(self.transforms[cur])
            cur = self.transforms[cur]['father']
        chain.reverse()
        M = mat4_identity()
        sign_x = 1.0
        sign_y = 1.0
        for tf in chain:
            M = mat4_mul(M, trs_mat4(tf['pos'], tf['rot'], tf['scale']))
            if tf['scale'][0] < 0:
                sign_x = -sign_x
            if tf['scale'][1] < 0:
                sign_y = -sign_y
        return M, sign_x, sign_y

    def world_pos(self, tf_id):
        M, _, _ = self.world_matrix_and_signs(tf_id)
        return clean_vec([M[0][3], M[1][3], M[2][3]])

    def sprite_entry(self, go_id, name_override=None):
        go = self.gos[go_id]
        tf = self.get_go_transform(go_id)
        sr_ids = self.get_go_component(go_id, 212)
        if not sr_ids or sr_ids[0] not in self.srs:
            return None
        sr = self.srs[sr_ids[0]]
        if not sr['sprite_asset']:
            return None
        M, sx, sy = self.world_matrix_and_signs(tf['id'])
        pos, euler, scale = decompose_sprite_world_matrix(M, sx, sy)
        return {
            'name': name_override if name_override is not None else go['name'],
            'sprite': asset_to_img_path(sr['sprite_asset']),
            'pos': pos,
            'eulerDeg': euler,
            'scale': scale,
            'order': sr['order'],
            'color': clean_vec(sr['color'], 4),
        }

    def box_bounds_world(self, go_id):
        tf = self.get_go_transform(go_id)
        box_ids = self.get_go_component(go_id, 61)
        box = self.boxes[box_ids[0]]
        M, _, _ = self.world_matrix_and_signs(tf['id'])
        ox, oy = box['offset']
        sx, sy = box['size']
        corners = [
            mat4_transform_point(M, [ox - sx*0.5, oy - sy*0.5, 0.0]),
            mat4_transform_point(M, [ox + sx*0.5, oy - sy*0.5, 0.0]),
            mat4_transform_point(M, [ox - sx*0.5, oy + sy*0.5, 0.0]),
            mat4_transform_point(M, [ox + sx*0.5, oy + sy*0.5, 0.0]),
        ]
        xs = [c[0] for c in corners]
        ys = [c[1] for c in corners]
        return {
            'minX': clean_num(min(xs)),
            'maxX': clean_num(max(xs)),
            'minY': clean_num(min(ys)),
            'maxY': clean_num(max(ys)),
        }

    def parse_bob_direction(self, go_id):
        for mb_id in self.get_go_component(go_id, 114):
            mb = self.mbs.get(mb_id)
            if mb and mb['script'] == 'Scripts/BobDirection.cs':
                ft = mb['fields_text']
                def get_f(key, default=0.0):
                    m = re.search(rf'^\s*{re.escape(key)}:\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)', ft, flags=re.M)
                    return parse_float(m.group(1)) if m else default
                def get_b(key, default=False):
                    m = re.search(rf'^\s*{re.escape(key)}:\s*(\d+)', ft, flags=re.M)
                    return (int(m.group(1)) != 0) if m else default
                return {
                    'vtMin': clean_num(get_f('_vt_min')),
                    'vtMax': clean_num(get_f('_vt_max')),
                    'hasGenX': get_b('_has_gen_x'),
                    'genXMinMin': clean_num(get_f('_gen_x_min_min')),
                    'genXMinMax': clean_num(get_f('_gen_x_min_max')),
                    'genXMaxMin': clean_num(get_f('_gen_x_max_min')),
                    'genXMaxMax': clean_num(get_f('_gen_x_max_max')),
                    'xMin': clean_num(get_f('_x_min')),
                    'xMax': clean_num(get_f('_x_max')),
                    'hasStartT': get_b('_has_start_t'),
                    'startT': clean_num(get_f('_start_t')),
                    'local': get_b('_local'),
                    'isTalkingHead': get_b('_is_talking_head'),
                }
        return None


def asset_to_img_path(asset_rel):
    """Map Unity Assets-relative sprite path to runtime img/... path."""
    if not asset_rel:
        return None
    asset_rel = asset_rel.replace('\\', '/')
    return 'img/' + asset_rel


def read_png_size(path):
    with open(path, 'rb') as f:
        header = f.read(24)
    if len(header) < 24 or header[:8] != b'\x89PNG\r\n\x1a\n':
        raise ValueError(f"Not a valid PNG: {path}")
    w, h = struct.unpack('>II', header[16:24])
    return [w, h]


# ---------------------------------------------------------------------------
# Step 1: Copy runtime assets
# ---------------------------------------------------------------------------

def copy_png_tree(src_root, dst_root):
    copied = []
    for dirpath, _, filenames in os.walk(src_root):
        for fn in sorted(filenames):
            if fn.lower().endswith('.png'):
                src_file = os.path.join(dirpath, fn)
                rel = os.path.relpath(src_file, src_root)
                dst_file = os.path.join(dst_root, rel)
                os.makedirs(os.path.dirname(dst_file), exist_ok=True)
                shutil.copy2(src_file, dst_file)
                copied.append(dst_file)
    return copied

def extract_files():
    # Clean target directories so stale/excluded files cannot linger
    for d in (IMG_DIR, SND_DIR, FONTS_DIR):
        if os.path.exists(d):
            shutil.rmtree(d)
        os.makedirs(d, exist_ok=True)
    os.makedirs(DATA_DIR, exist_ok=True)

    # 1. img/
    png_files = []
    resource_subdirs = ['Player1', 'Enemy2', 'Enemy3', 'Enemy Goalie', 'Ball', 'Catch', 'Collision']
    for sub in resource_subdirs:
        src = os.path.join(SOURCE_ASSETS, 'Resources', sub)
        dst = os.path.join(IMG_DIR, 'Resources', sub)
        if not os.path.isdir(src):
            raise FileNotFoundError(f"Missing resource folder: {src}")
        png_files.extend(copy_png_tree(src, dst))

    # Sprites/
    png_files.extend(copy_png_tree(
        os.path.join(SOURCE_ASSETS, 'Sprites'),
        os.path.join(IMG_DIR, 'Sprites'),
    ))

    # Data/blob_shadow.png and Data/Release/*.png
    os.makedirs(os.path.join(IMG_DIR, 'Data'), exist_ok=True)
    blob_src = os.path.join(SOURCE_ASSETS, 'Data', 'blob_shadow.png')
    blob_dst = os.path.join(IMG_DIR, 'Data', 'blob_shadow.png')
    shutil.copy2(blob_src, blob_dst)
    png_files.append(blob_dst)

    png_files.extend(copy_png_tree(
        os.path.join(SOURCE_ASSETS, 'Data', 'Release'),
        os.path.join(IMG_DIR, 'Data', 'Release'),
    ))

    # Play-Play-Fun-Logo-200x115.png
    ppf_src = os.path.join(SOURCE_ASSETS, 'Play-Play-Fun-Logo-200x115.png')
    ppf_dst = os.path.join(IMG_DIR, 'Play-Play-Fun-Logo-200x115.png')
    shutil.copy2(ppf_src, ppf_dst)
    png_files.append(ppf_dst)

    # Build spriteSizes map
    sprite_sizes = {}
    for p in sorted(png_files):
        rel = os.path.relpath(p, ROOT).replace('\\', '/')
        sprite_sizes[rel] = read_png_size(p)

    # 2. snd/ (flat)
    audio_src_root = os.path.join(SOURCE_ASSETS, 'Data', 'Audio')
    snd_files = {}
    for dirpath, _, filenames in os.walk(audio_src_root):
        for fn in sorted(filenames):
            if fn.lower().endswith(('.mp3', '.wav')):
                src_file = os.path.join(dirpath, fn)
                dst_file = os.path.join(SND_DIR, fn)
                shutil.copy2(src_file, dst_file)
                clip_id = os.path.splitext(fn)[0]
                snd_files[clip_id] = 'snd/' + fn

    # 3. fonts/
    font_files = []
    for fn in ('CreakyFrank.ttf', 'gadugi.ttf'):
        src_file = os.path.join(SOURCE_ASSETS, fn)
        dst_file = os.path.join(FONTS_DIR, fn)
        shutil.copy2(src_file, dst_file)
        font_files.append('fonts/' + fn)

    return sprite_sizes, dict(sorted(snd_files.items())), font_files


# ---------------------------------------------------------------------------
# Step 2: Parse Main.unity & Prefabs -> data/scene_data.json
# ---------------------------------------------------------------------------

def load_prefab_with_scene_mods(scene_doc, prefab_rel, guid_map):
    """Load a prefab and apply matching PrefabInstance modifications from Main.unity."""
    prefab_path = os.path.join(SOURCE_ASSETS, prefab_rel)
    pdoc = UnityDocSet(prefab_path, guid_map)
    for pi in scene_doc.prefabs.values():
        if pi['prefab_asset'] == prefab_rel:
            pdoc.apply_modifications(pi['mods'])
            break
    return pdoc

def extract_camera(pdoc, go_name):
    go_id = pdoc.find_go_by_name(go_name)[0]
    tf = pdoc.get_go_transform(go_id)
    cam_id = pdoc.get_go_component(go_id, 20)[0]
    cam = pdoc.cameras[cam_id]
    M, sx, sy = pdoc.world_matrix_and_signs(tf['id'])
    pos, euler, _ = decompose_sprite_world_matrix(M, sx, sy)
    return {
        'pos': pos,
        'eulerDeg': euler,
        'fov': clean_num(cam['fov']),
        'near': clean_num(cam['near']),
        'far': clean_num(cam['far']),
    }

def extract_goal_post(scene, go_name):
    go_id = scene.find_go_by_name(go_name)[0]
    tf = scene.get_go_transform(go_id)
    gp_pos = scene.world_pos(tf['id'])

    # AnimatedGoalPost MB
    open_sprite = None
    closed_sprite = None
    confetti_pts = []
    for mb_id in scene.get_go_component(go_id, 114):
        mb = scene.mbs.get(mb_id)
        if mb and mb['script'] == 'Scripts/AnimatedGoalPost.cs':
            ft = mb['fields_text']
            m_open = re.search(r'_sprite_mouth_open:\s*(\{[^}]+\})', ft)
            m_closed = re.search(r'_sprite_mouth_closed:\s*(\{[^}]+\})', ft)
            if m_open:
                _, g = parse_ref(m_open.group(1))
                open_sprite = asset_to_img_path(scene.guid_map.get(g))
            if m_closed:
                _, g = parse_ref(m_closed.group(1))
                closed_sprite = asset_to_img_path(scene.guid_map.get(g))
            if '_confetti_spawn_point:' in ft:
                cblk = ft.split('_confetti_spawn_point:')[1]
                for m_cf in re.finditer(r'-\s*\{fileID:\s*(-?\d+)\}', cblk):
                    cf_go = int(m_cf.group(1))
                    if cf_go in scene.gos:
                        cf_tf = scene.get_go_transform(cf_go)
                        confetti_pts.append(scene.world_pos(cf_tf['id']))

    # Root child
    root_go = scene.find_go_by_name('Root', parent_tf=tf['id'])[0]
    root_tf = scene.get_go_transform(root_go)

    # Image child of Root
    img_go = scene.find_go_by_name('Image', parent_tf=root_tf['id'])[0]
    img_tf = scene.get_go_transform(img_go)
    img_entry = scene.sprite_entry(img_go)
    img_entry['openSprite'] = open_sprite
    img_entry['closedSprite'] = closed_sprite
    img_entry['localPos'] = clean_vec(img_tf['pos'])
    img_entry['localEulerDeg'] = clean_vec(quat_to_unity_euler_deg(img_tf['rot']))
    img_entry['localScale'] = clean_vec(img_tf['scale'])

    # Tongue & Shadows children of Image
    tongue_entry = None
    shadows = []
    for ctf_id in img_tf['children']:
        cgo_id = scene.transforms[ctf_id]['go']
        cname = scene.gos[cgo_id]['name']
        entry = scene.sprite_entry(cgo_id)
        if not entry:
            continue
        ctf = scene.transforms[ctf_id]
        if cname == 'Tongue':
            entry['localPos'] = clean_vec(ctf['pos'])
            entry['localEulerDeg'] = clean_vec(quat_to_unity_euler_deg(ctf['rot']))
            entry['localScale'] = clean_vec(ctf['scale'])
            tongue_entry = entry
        elif 'Shadow' in cname:
            shadows.append(entry)

    return {
        'pos': gp_pos,
        'root': {
            'pos': clean_vec(root_tf['pos']),
            'eulerDeg': clean_vec(quat_to_unity_euler_deg(root_tf['rot'])),
            'scale': clean_vec(root_tf['scale']),
        },
        'image': img_entry,
        'tongue': tongue_entry,
        'shadows': shadows,
        'confettiSpawnPoints': confetti_pts,
    }

def collect_sprites_recursive(doc, tf_id, out_list, prefix=''):
    go_id = doc.transforms[tf_id]['go']
    go = doc.gos[go_id]
    label = f"{prefix}/{go['name']}" if prefix else go['name']
    entry = doc.sprite_entry(go_id, name_override=label)
    if entry:
        out_list.append(entry)
    for ctf_id in doc.transforms[tf_id]['children']:
        if ctf_id in doc.transforms:
            collect_sprites_recursive(doc, ctf_id, out_list, label)

def extract_fans(scene, parent_name, is_fg):
    parent_go = scene.find_go_by_name(parent_name)[0]
    parent_tf = scene.get_go_transform(parent_go)
    fans = []
    for ctf_id in parent_tf['children']:
        fan_go = scene.transforms[ctf_id]['go']
        fan_name = scene.gos[fan_go]['name']
        bob = scene.parse_bob_direction(fan_go)
        # Root -> Image -> Shadow
        root_gos = scene.find_go_by_name('Root', parent_tf=ctf_id)
        if not root_gos:
            continue
        root_tf = scene.get_go_transform(root_gos[0])
        img_gos = scene.find_go_by_name('Image', parent_tf=root_tf['id'])
        if not img_gos:
            continue
        img_go = img_gos[0]
        img_tf = scene.get_go_transform(img_go)
        entry = scene.sprite_entry(img_go, name_override=fan_name)
        entry['isForeground'] = is_fg
        # Shadow child of Image
        shadow_entry = None
        for sh_tf in img_tf['children']:
            sh_go = scene.transforms[sh_tf]['go']
            sh = scene.sprite_entry(sh_go)
            if sh:
                shadow_entry = sh
                break
        if shadow_entry:
            entry['shadow'] = shadow_entry
        if bob:
            entry['bobParams'] = bob
            # Convenience summary fields matching prompt
            if bob['hasGenX']:
                entry['jumpRange'] = [bob['genXMinMin'], bob['genXMaxMax']]
            else:
                entry['jumpRange'] = [bob['xMin'], bob['xMax']]
            entry['jumpTime'] = [bob['vtMin'], bob['vtMax']]
        fans.append(entry)
    return fans

def extract_title_env(pdoc):
    holder_go = pdoc.find_go_by_name('TitleEnvHolder')[0]
    holder_tf = pdoc.get_go_transform(holder_go)
    M_holder, _, _ = pdoc.world_matrix_and_signs(holder_tf['id'])

    def holder_local_entry(go_id):
        tf = pdoc.get_go_transform(go_id)
        sr = pdoc.srs[pdoc.get_go_component(go_id, 212)[0]]
        # Compute transform relative to TitleEnvHolder
        chain = []
        cur = tf['id']
        while cur and cur != holder_tf['id']:
            chain.append(pdoc.transforms[cur])
            cur = pdoc.transforms[cur]['father']
        chain.reverse()
        M_rel = mat4_identity()
        sx, sy = 1.0, 1.0
        for t in chain:
            M_rel = mat4_mul(M_rel, trs_mat4(t['pos'], t['rot'], t['scale']))
            if t['scale'][0] < 0: sx = -sx
            if t['scale'][1] < 0: sy = -sy
        h_pos, h_euler, h_scale = decompose_sprite_world_matrix(M_rel, sx, sy)
        M_w, wsx, wsy = pdoc.world_matrix_and_signs(tf['id'])
        w_pos, w_euler, w_scale = decompose_sprite_world_matrix(M_w, wsx, wsy)
        return {
            'sprite': asset_to_img_path(sr['sprite_asset']),
            'localPos': clean_vec(tf['pos']),
            'localEulerDeg': clean_vec(quat_to_unity_euler_deg(tf['rot'])),
            'localScale': clean_vec(tf['scale']),
            'holderPos': h_pos,
            'holderEulerDeg': h_euler,
            'holderScale': h_scale,
            'worldPos': w_pos,
            'worldEulerDeg': w_euler,
            'worldScale': w_scale,
            'order': sr['order'],
            'color': clean_vec(sr['color'], 4),
        }

    spotco_go = pdoc.find_go_by_name('SpotcoLogo', parent_tf=holder_tf['id'])[0]
    spotco_tf = pdoc.get_go_transform(spotco_go)
    spotco_ppf_go = pdoc.find_go_by_name('PlayPlayFunLogo', parent_tf=spotco_tf['id'])[0]

    credits_go = pdoc.find_go_by_name('Credits', parent_tf=holder_tf['id'])[0]
    credits_tf = pdoc.get_go_transform(credits_go)
    credits_ppf_go = pdoc.find_go_by_name('PlayPlayFunLogo', parent_tf=credits_tf['id'])[0]

    click_go = pdoc.find_go_by_name('ClickAnywhereToStart', parent_tf=holder_tf['id'])[0]
    cover_go = pdoc.find_go_by_name('Cover', parent_tf=holder_tf['id'])[0]
    mnm_base_go = pdoc.find_go_by_name('MNMBase', parent_tf=holder_tf['id'])[0]
    mnm_logo_go = pdoc.find_go_by_name('MNMLogo', parent_tf=holder_tf['id'])[0]
    fade_go = pdoc.find_go_by_name('CameraFade', parent_tf=holder_tf['id'])[0]

    return {
        'root': {
            'pos': clean_vec(holder_tf['pos']),
            'eulerDeg': clean_vec(quat_to_unity_euler_deg(holder_tf['rot'])),
            'scale': clean_vec(holder_tf['scale']),
        },
        'SpotcoLogo': holder_local_entry(spotco_go),
        'SpotcoPlayPlayFunLogo': holder_local_entry(spotco_ppf_go),
        'Credits': holder_local_entry(credits_go),
        'CreditsPlayPlayFunLogo': holder_local_entry(credits_ppf_go),
        'ClickAnywhereToStart': holder_local_entry(click_go),
        'Cover': holder_local_entry(cover_go),
        'MNMBase': holder_local_entry(mnm_base_go),
        'MNMLogo': holder_local_entry(mnm_logo_go),
        'CameraFade': holder_local_entry(fade_go),
    }

def extract_tv_setting(pdoc, scene):
    root_go = pdoc.find_go_by_name('TVSetting')[0]
    root_tf = pdoc.get_go_transform(root_go)

    def tv_sprite(go_id):
        tf = pdoc.get_go_transform(go_id)
        entry = pdoc.sprite_entry(go_id)
        entry['localPos'] = clean_vec(tf['pos'])
        entry['localEulerDeg'] = clean_vec(quat_to_unity_euler_deg(tf['rot']))
        entry['localScale'] = clean_vec(tf['scale'])
        bob = pdoc.parse_bob_direction(go_id)
        if bob:
            entry['bobParams'] = bob
        return entry

    back_go = pdoc.find_go_by_name('Back', parent_tf=root_tf['id'])[0]
    fence_go = pdoc.find_go_by_name('Fence', parent_tf=root_tf['id'])[0]
    tv_go = pdoc.find_go_by_name('TV', parent_tf=root_tf['id'])[0]
    tv_tf = pdoc.get_go_transform(tv_go)
    plane_go = pdoc.find_go_by_name('Plane', parent_tf=tv_tf['id'])[0]
    plane_tf = pdoc.get_go_transform(plane_go)

    # Compute exact world bounds of Unity 10x10 XZ Plane mesh
    M_plane, _, _ = pdoc.world_matrix_and_signs(plane_tf['id'])
    p_center = mat4_transform_point(M_plane, [0.0, 0.0, 0.0])
    p_px = mat4_transform_point(M_plane, [5.0, 0.0, 0.0])
    p_nx = mat4_transform_point(M_plane, [-5.0, 0.0, 0.0])
    p_pz = mat4_transform_point(M_plane, [0.0, 0.0, 5.0])
    p_nz = mat4_transform_point(M_plane, [0.0, 0.0, -5.0])
    width = math.sqrt(sum((p_px[i] - p_nx[i])**2 for i in range(3)))
    height = math.sqrt(sum((p_pz[i] - p_nz[i])**2 for i in range(3)))

    table_go = pdoc.find_go_by_name('Table', parent_tf=root_tf['id'])[0]
    table_tf = pdoc.get_go_transform(table_go)

    def extract_skele(name):
        body_go = pdoc.find_go_by_name(name, parent_tf=table_tf['id'])[0]
        body_tf = pdoc.get_go_transform(body_go)
        arm_go = pdoc.find_go_by_name('Arm', parent_tf=body_tf['id'])[0]
        head_go = pdoc.find_go_by_name('Head', parent_tf=body_tf['id'])[0]
        head_tf = pdoc.get_go_transform(head_go)
        jaw_go = pdoc.find_go_by_name('Jaw', parent_tf=head_tf['id'])[0]
        return {
            'body': tv_sprite(body_go),
            'arm': tv_sprite(arm_go),
            'head': tv_sprite(head_go),
            'jaw': tv_sprite(jaw_go),
        }

    zoom_start_go = pdoc.find_go_by_name('ZoomInStart', parent_tf=root_tf['id'])[0]
    zoom_target_go = pdoc.find_go_by_name('ZoomInTarget', parent_tf=root_tf['id'])[0]

    # Environment/Logo/Image (MNM_logo shown on field during TV broadcast)
    env_go = scene.find_go_by_name('Environment')[0]
    env_tf = scene.get_go_transform(env_go)
    logo_go = scene.find_go_by_name('Logo', parent_tf=env_tf['id'])[0]
    logo_tf = scene.get_go_transform(logo_go)
    logo_img_go = scene.find_go_by_name('Image', parent_tf=logo_tf['id'])[0]
    mnm_logo = scene.sprite_entry(logo_img_go, name_override='MNM_logo')

    return {
        'root': {
            'pos': clean_vec(root_tf['pos']),
            'eulerDeg': clean_vec(quat_to_unity_euler_deg(root_tf['rot'])),
            'scale': clean_vec(root_tf['scale']),
        },
        'Back': tv_sprite(back_go),
        'Fence': tv_sprite(fence_go),
        'TV': tv_sprite(tv_go),
        'TVScreenPlane': {
            'pos': clean_vec(p_center),
            'eulerDeg': clean_vec(quat_to_unity_euler_deg(plane_tf['rot'])),
            'scale': clean_vec([width, height, 1.0]),
            'localPos': clean_vec(plane_tf['pos']),
            'localEulerDeg': clean_vec(quat_to_unity_euler_deg(plane_tf['rot'])),
            'localScale': clean_vec(plane_tf['scale']),
            'width': clean_num(width),
            'height': clean_num(height),
        },
        'Table': tv_sprite(table_go),
        'SkeleLeft': extract_skele('SkeleLeft'),
        'SkeleRight': extract_skele('SkeleRight'),
        'ZoomInStart': pdoc.world_pos(pdoc.get_go_transform(zoom_start_go)['id']),
        'ZoomInTarget': pdoc.world_pos(pdoc.get_go_transform(zoom_target_go)['id']),
        'MNM_logo': mnm_logo,
    }


def extract_scene_data(guid_map, sprite_sizes, audio_clips):
    scene = UnityDocSet(os.path.join(SOURCE_ASSETS, 'Scenes', 'Main.unity'), guid_map)

    # Load prefabs with Main.unity modifications applied
    game_cam_doc = load_prefab_with_scene_mods(scene, 'Prefabs/GameCamera.prefab', guid_map)
    tv_cam_doc = load_prefab_with_scene_mods(scene, 'Prefabs/TVCamera.prefab', guid_map)
    field_cam_doc = load_prefab_with_scene_mods(scene, 'Prefabs/FieldRenderCamera.prefab', guid_map)
    title_doc = load_prefab_with_scene_mods(scene, 'Prefabs/TitleEnvHolder.prefab', guid_map)
    tv_setting_doc = load_prefab_with_scene_mods(scene, 'Prefabs/TVSetting.prefab', guid_map)

    # 1. Cameras
    cameras = {
        'gameCamera': extract_camera(game_cam_doc, 'GameCamera'),
        'titleCamera': extract_camera(title_doc, 'TitleCamera'),
        'tvCamera': extract_camera(tv_cam_doc, 'TVCamera'),
        'fieldRenderCamera': extract_camera(field_cam_doc, 'FieldRenderCamera'),
    }

    # 2. Bounds
    bounds = {
        'gameBounds': scene.box_bounds_world(scene.find_go_by_name('GameBounds')[0]),
        'minGameBounds': scene.box_bounds_world(scene.find_go_by_name('MinGameBounds')[0]),
        'ballBounds': scene.box_bounds_world(scene.find_go_by_name('BallBounds')[0]),
        'refGameBounds': scene.box_bounds_world(scene.find_go_by_name('RefGameBounds')[0]),
        'playerGoalBox': scene.box_bounds_world(scene.find_go_by_name('GoalPostPlayer')[0]),
        'enemyGoalBox': scene.box_bounds_world(scene.find_go_by_name('GoalPostEnemy')[0]),
    }

    # 3. FieldController grid & goal lines + RefereeHolder points
    fc_go = scene.find_go_by_name('FieldController')[0]
    fc_tf = scene.get_go_transform(fc_go)
    fc_mb = None
    for mb_id in scene.get_go_component(fc_go, 114):
        if scene.mbs[mb_id]['script'] == 'Scripts/FieldController.cs':
            fc_mb = scene.mbs[mb_id]
            break

    def ref_tf_pos(field_name):
        m = re.search(rf'{re.escape(field_name)}:\s*\{{fileID:\s*(-?\d+)\}}', fc_mb['fields_text'])
        return scene.world_pos(int(m.group(1)))

    # Traverse Grid in Unity sibling order (GetComponentsInChildren<BoxCollider2D>)
    grid_go = scene.find_go_by_name('Grid', parent_tf=fc_tf['id'])[0]
    grid_tf = scene.get_go_transform(grid_go)
    regions_sibling = []
    def walk_grid(tf_id):
        go_id = scene.transforms[tf_id]['go']
        box_ids = scene.get_go_component(go_id, 61)
        if box_ids:
            box = scene.boxes[box_ids[0]]
            M, _, _ = scene.world_matrix_and_signs(tf_id)
            wpos = clean_vec(mat4_transform_point(M, [box['offset'][0], box['offset'][1], 0.0]))
            regions_sibling.append((scene.gos[go_id]['name'], wpos))
        for ctf in scene.transforms[tf_id]['children']:
            walk_grid(ctf)
    walk_grid(grid_tf['id'])

    # Verify sibling order equals integer name order 0..17
    names_in_order = [int(n) for n, _ in regions_sibling]
    if names_in_order != list(range(18)):
        raise RuntimeError(f"Field Grid sibling order mismatch: {names_in_order}")
    regions = [pos for _, pos in regions_sibling]

    ref_holder_go = scene.find_go_by_name('RefereeHolder')[0]
    ref_holder_tf = scene.get_go_transform(ref_holder_go)
    def ref_child_pos(name):
        cid = scene.find_go_by_name(name, parent_tf=ref_holder_tf['id'])[0]
        return scene.world_pos(scene.get_go_transform(cid)['id'])

    field = {
        'regions': regions,
        'leftGoalLineTop': ref_tf_pos('_leftGoalLineTop'),
        'leftGoalLineBottom': ref_tf_pos('_leftGoalLineBottom'),
        'rightGoalLineTop': ref_tf_pos('_rightGoalLineTop'),
        'rightGoalLineBottom': ref_tf_pos('_rightGoalLineBottom'),
        'refLeftGoalLine': ref_child_pos('LeftGoalLine'),
        'refRightGoalLine': ref_child_pos('RightGoalLine'),
        'refCenter': ref_child_pos('Center'),
        'refTopBase': ref_child_pos('TopBase'),
        'refBottomBase': ref_child_pos('BottomBase'),
    }

    # 4. GoalPosts
    goal_posts = {
        'player': extract_goal_post(scene, 'GoalPostPlayer'),
        'enemy': extract_goal_post(scene, 'GoalPostEnemy'),
    }

    # 5. Environment: grounds, stands, sideDetails, fans, cheerLeaders
    grounds = []
    grounds_tf = scene.get_go_transform(scene.find_go_by_name('Grounds')[0])
    for ctf in grounds_tf['children']:
        collect_sprites_recursive(scene, ctf, grounds)

    stands = []
    stands_tf = scene.get_go_transform(scene.find_go_by_name('Stands')[0])
    for ctf in stands_tf['children']:
        collect_sprites_recursive(scene, ctf, stands)

    side_details = []
    cheer_leaders = []
    side_tf = scene.get_go_transform(scene.find_go_by_name('SideDetail')[0])
    for ctf in side_tf['children']:
        cgo = scene.transforms[ctf]['go']
        cname = scene.gos[cgo]['name']
        if cname.startswith('CheerLeader'):
            bob = scene.parse_bob_direction(cgo)
            img_go = scene.find_go_by_name('Image', parent_tf=ctf)[0]
            sh_gos = scene.find_go_by_name('Shadow', parent_tf=ctf)
            cl = scene.sprite_entry(img_go, name_override=cname)
            if sh_gos:
                cl['shadow'] = scene.sprite_entry(sh_gos[0])
            if bob:
                cl['bobParams'] = bob
            cheer_leaders.append(cl)
        else:
            collect_sprites_recursive(scene, ctf, side_details)

    fans = extract_fans(scene, 'Fans', False) + extract_fans(scene, 'FGFans', True)

    environment = {
        'grounds': grounds,
        'stands': stands,
        'sideDetails': side_details,
        'fans': fans,
        'cheerLeaders': cheer_leaders,
    }

    # 6. TitleEnv & TVSetting
    title_env = extract_title_env(title_doc)
    tv_setting = extract_tv_setting(tv_setting_doc, scene)

    # Verify audioClips against Main.prefab AudioLoader
    main_prefab_path = os.path.join(SOURCE_ASSETS, 'Prefabs', 'Main.prefab')
    with open(main_prefab_path, 'r', encoding='utf-8') as f:
        mp = f.read()
    m_ids = re.search(r'AudioClipIds:\n((?:  - .*\n)+)', mp)
    expected_ids = [line.strip()[2:].strip() for line in m_ids.group(1).strip().splitlines()]
    missing_audio = [cid for cid in expected_ids if cid not in audio_clips]
    if missing_audio:
        raise RuntimeError(f"Missing audio clips from Main.prefab: {missing_audio}")

    return {
        'cameras': cameras,
        'bounds': bounds,
        'field': field,
        'goalPosts': goal_posts,
        'environment': environment,
        'titleEnv': title_env,
        'tvSetting': tv_setting,
        'spriteSizes': sprite_sizes,
        'audioClips': audio_clips,
    }


# ---------------------------------------------------------------------------
# Verification
# ---------------------------------------------------------------------------

def collect_img_paths(obj, out_set):
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k == 'spriteSizes':
                continue
            collect_img_paths(v, out_set)
    elif isinstance(obj, list):
        for item in obj:
            collect_img_paths(item, out_set)
    elif isinstance(obj, str) and obj.startswith('img/'):
        out_set.add(obj)

def verify_all(data, font_files):
    # 1. Every referenced img/... path exists on disk and in spriteSizes
    referenced_imgs = set()
    collect_img_paths(data, referenced_imgs)
    missing_imgs = []
    for rel in sorted(referenced_imgs):
        full = os.path.join(ROOT, rel)
        if not os.path.isfile(full) or rel not in data['spriteSizes']:
            missing_imgs.append(rel)
    if missing_imgs:
        raise RuntimeError(f"Missing referenced sprites: {missing_imgs}")

    # 2. Every audio clip exists on disk (expect 26)
    for cid, rel in data['audioClips'].items():
        if not os.path.isfile(os.path.join(ROOT, rel)):
            raise RuntimeError(f"Missing audio file for {cid}: {rel}")
    if len(data['audioClips']) != 26:
        raise RuntimeError(f"Expected 26 audio clips, found {len(data['audioClips'])}")

    # 3. Fonts exist
    for rel in font_files:
        if not os.path.isfile(os.path.join(ROOT, rel)):
            raise RuntimeError(f"Missing font: {rel}")

    # 4. Forbidden files check
    forbidden = ('NGUI_Skin_volume_1', 'mnm_button.png', 'Tyrian-Carrot-746836.png',
                 'white.png', 'Player2', 'Player3', 'Enemy1', '.meta', '.keystore')
    for base in (IMG_DIR, SND_DIR, FONTS_DIR):
        for dp, dns, fns in os.walk(base):
            for name in dns + fns:
                for bad in forbidden:
                    if bad in name:
                        raise RuntimeError(f"Forbidden asset copied: {os.path.join(dp, name)}")

    return len(referenced_imgs)


def main():
    guid_map = build_guid_map()
    sprite_sizes, audio_clips, font_files = extract_files()
    data = extract_scene_data(guid_map, sprite_sizes, audio_clips)

    with open(SCENE_DATA_PATH, 'w', encoding='utf-8') as f:
        json.dump(data, f, indent=2)

    ref_img_count = verify_all(data, font_files)

    # Summary stats
    env = data['environment']
    fg_fans = sum(1 for fan in env['fans'] if fan.get('isForeground'))
    bg_fans = len(env['fans']) - fg_fans
    print("=== Asset & Scene Extraction Complete ===")
    print(f"PNGs extracted      : {len(data['spriteSizes'])} ({ref_img_count} unique sprites referenced in scene_data.json)")
    print(f"Audio clips         : {len(data['audioClips'])} (flat in snd/)")
    print(f"Fonts               : {len(font_files)} ({', '.join(font_files)})")
    print(f"scene_data.json     : {os.path.getsize(SCENE_DATA_PATH):,} bytes")
    print(f"Environment counts  : grounds={len(env['grounds'])}, stands={len(env['stands'])}, "
          f"sideDetails={len(env['sideDetails'])}, fans={len(env['fans'])} (bg={bg_fans}, fg={fg_fans}), "
          f"cheerLeaders={len(env['cheerLeaders'])}")
    print("\n--- Cameras ---")
    for k, c in data['cameras'].items():
        print(f"  {k:18s}: pos={c['pos']} euler={c['eulerDeg']} fov={c['fov']}")
    print("\n--- Bounds ---")
    for k, b in data['bounds'].items():
        print(f"  {k:15s}: X=[{b['minX']:.1f}, {b['maxX']:.1f}] Y=[{b['minY']:.1f}, {b['maxY']:.1f}]")
    print("\n--- Field ---")
    regs = data['field']['regions']
    xs = [r[0] for r in regs]
    ys = [r[1] for r in regs]
    print(f"  regions (18)      : X=[{min(xs):.2f}, {max(xs):.2f}] Y=[{min(ys):.2f}, {max(ys):.2f}]")
    print(f"    reg[0]={regs[0]}, reg[1]={regs[1]}, reg[2]={regs[2]}")
    print(f"    reg[7]={regs[7]}, reg[10]={regs[10]} (center={(regs[7][0]+regs[10][0])/2:.1f}, {(regs[7][1]+regs[10][1])/2:.1f})")
    print(f"    reg[15]={regs[15]}, reg[16]={regs[16]}, reg[17]={regs[17]}")
    print(f"  leftGoalLine      : top={data['field']['leftGoalLineTop']} bottom={data['field']['leftGoalLineBottom']}")
    print(f"  rightGoalLine     : top={data['field']['rightGoalLineTop']} bottom={data['field']['rightGoalLineBottom']}")
    print(f"  ref points        : left={data['field']['refLeftGoalLine']} right={data['field']['refRightGoalLine']} "
          f"center={data['field']['refCenter']} top={data['field']['refTopBase']} bottom={data['field']['refBottomBase']}")
    print("\n--- GoalPosts ---")
    for side in ('player', 'enemy'):
        gp = data['goalPosts'][side]
        print(f"  {side:6s}: pos={gp['pos']} imgPos={gp['image']['pos']} tonguePos={gp['tongue']['pos']} "
              f"shadows={len(gp['shadows'])} confetti={gp['confettiSpawnPoints']}")
    print("\n--- TV Setting ---")
    tv = data['tvSetting']
    print(f"  ZoomInStart={tv['ZoomInStart']} ZoomInTarget={tv['ZoomInTarget']}")
    print(f"  TVScreenPlane: pos={tv['TVScreenPlane']['pos']} size={tv['TVScreenPlane']['width']}x{tv['TVScreenPlane']['height']}")
    print(f"  MNM_logo: pos={tv['MNM_logo']['pos']} scale={tv['MNM_logo']['scale']}")
    print("\nALL VERIFICATIONS PASSED!")


if __name__ == '__main__':
    main()
