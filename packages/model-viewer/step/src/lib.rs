// SPDX-License-Identifier: MIT
//! Reads a STEP file into the triangles `<void-model-viewer>` draws. The geometry is solidcore's (see
//! `engine`); this crate walks the file's parts, places and colours them, and lays the result out in memory.
//!
//! Called from JavaScript (`src/step-worker.ts`), one file for each instance of the module:
//! `alloc(bytes)` makes room for the file, `skip(item)` leaves a solid out, `read()` reads it and returns
//! the length of the answer at `answer()`. A trap leaves the solid being read in `current()`, so the caller
//! can start again without it.

use std::cell::{Cell, RefCell};
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

use step_engine::{self as engine, Brep, Colour, Exchange, ItemKind, ProductStructure};

/// Row vectors: a point is `[x, y, z, 1] · M`.
type Matrix = [[f64; 4]; 4];
const IDENTITY: Matrix = [[1., 0., 0., 0.], [0., 1., 0., 0.], [0., 0., 1., 0.], [0., 0., 0., 1.]];

/// The farthest a facet stands off its surface, as a share of the solid's size, and never under a micron.
const CHORD: f64 = 1e-3;
const MIN_CHORD: f64 = 1e-3;
/// Vertices of all meshes together. More does not fit the 4 GB a module can address, once it is copied out.
const MAX_VERTICES: usize = 40_000_000;

/// sRGB, and the opacity's bits (so that it can be a key).
type Paint = ([u8; 3], u32);

/// `f64` in the solid's own frame, `f32` where the assembly puts it.
struct Mesh<T> {
    name: String,
    paint: Option<Paint>,
    positions: Vec<T>,
    normals: Vec<T>,
    indices: Vec<u32>,
}

impl Mesh<f64> {
    fn placed(&self, m: &Matrix) -> Mesh<f32> {
        let to = |v: &[f64], w: f64| -> [f32; 3] { std::array::from_fn(|k| (v[0] * m[0][k] + v[1] * m[1][k] + v[2] * m[2][k] + w * m[3][k]) as f32) };
        let mut indices = self.indices.clone();
        if mirrors(m) {
            // A mirrored part would be inside out.
            indices.chunks_exact_mut(3).for_each(|t| t.swap(1, 2));
        }
        Mesh {
            name: self.name.clone(),
            paint: self.paint,
            positions: self.positions.chunks_exact(3).flat_map(|p| to(p, 1.)).collect(),
            normals: self.normals.chunks_exact(3).flat_map(|n| to(n, 0.)).collect(),
            indices,
        }
    }
}

/// A solid, or the faces that are left of one. Each shell comes with the file's entity of each of its faces.
struct Body {
    item: u64,
    name: String,
    shells: Vec<(Brep, Vec<u64>)>,
}

impl From<engine::Solid> for Body {
    fn from(s: engine::Solid) -> Self {
        Body { item: s.item, name: s.name, shells: vec![(s.brep, s.face_origin)] }
    }
}

#[derive(Default)]
struct Model {
    meshes: Vec<Mesh<f32>>,
    /// What was left out, and why.
    notes: Vec<String>,
}

/// The colour the file gives each item: a solid, a shell or a face. A style that overrides another wins.
fn paints(structure: &ProductStructure) -> HashMap<u64, Paint> {
    let mut out = HashMap::new();
    let mut styles: Vec<_> = structure.styles.iter().collect();
    styles.sort_by_key(|s| s.overrides.is_none());
    for style in styles {
        let paint = style.surface.iter().find_map(|s| {
            let rgb = match s.rendering.as_ref().or(s.fill.as_ref())? {
                Colour::Rgb { rgb, .. } => *rgb,
                Colour::PreDefined { rgb, .. } => (*rgb)?,
            };
            let opacity = (1. - s.transparency.unwrap_or(0.)).clamp(0., 1.) as f32;
            Some((rgb.map(|v| (v.clamp(0., 1.) * 255.).round() as u8), opacity.to_bits()))
        });
        if let Some(paint) = paint {
            out.entry(style.item).or_insert(paint);
        }
    }
    out
}

/// A name a person gave: exporters fill the others with nothing, or with the name of the entity.
fn given(name: &str) -> Option<&str> {
    let name = name.trim();
    (!name.is_empty() && !name.eq_ignore_ascii_case("none")).then_some(name)
}

fn mirrors(m: &Matrix) -> bool {
    let [a, b, c, _] = *m;
    a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]) < 0.
}

/// The diagonal of the box around the vertices.
fn size_of(body: &Body) -> f64 {
    let (mut lo, mut hi) = ([f64::INFINITY; 3], [f64::NEG_INFINITY; 3]);
    for v in body.shells.iter().flat_map(|(brep, _)| &brep.vertices) {
        for k in 0..3 {
            lo[k] = lo[k].min(v.point[k]);
            hi[k] = hi[k].max(v.point[k]);
        }
    }
    let size = (0..3).map(|k| (hi[k] - lo[k]).powi(2)).sum::<f64>().sqrt();
    if size.is_finite() && size > 0. { size } else { 1. }
}

/// What the file says about an item, whichever representation lists it.
struct Items {
    /// Where the assembly puts it, once for each time it is used.
    places: BTreeMap<u64, Vec<Matrix>>,
    /// The listed item a shell belongs to: the one that carries the colour and the name.
    owner: HashMap<u64, u64>,
    /// The units of the representation that lists it.
    unit: HashMap<u64, engine::Context>,
    names: HashMap<u64, String>,
    /// The name of the product it is the shape of.
    products: HashMap<u64, String>,
}

impl Items {
    fn new(ex: &Exchange, structure: &ProductStructure, notes: &mut Vec<String>) -> Self {
        let mut out = Items { places: BTreeMap::new(), owner: HashMap::new(), unit: HashMap::new(), names: HashMap::new(), products: HashMap::new() };
        for rep in &structure.representations {
            let context = rep.context.map(|c| engine::context(ex, c)).unwrap_or_default();
            for item in &rep.items {
                out.unit.insert(item.entity, context);
                if let Some(name) = given(&item.name) {
                    out.names.insert(item.entity, name.to_string());
                }
                if matches!(item.kind, ItemKind::Body(_)) {
                    for piece in engine::items(ex, item.entity) {
                        out.owner.insert(piece, item.entity);
                        out.unit.insert(piece, context);
                    }
                }
            }
        }
        // A product's shape lists its solids, or is linked to the representation that does.
        for definition in &structure.definitions {
            let Some(name) = structure.products.get(definition.product).and_then(|p| given(&p.name).or_else(|| given(&p.id))) else { continue };
            for &shape in &definition.shapes {
                let linked = structure.links.iter().filter(|l| l.transformation.is_none()).filter_map(|l| if l.rep_1 == shape { Some(l.rep_2) } else if l.rep_2 == shape { Some(l.rep_1) } else { None });
                for rep in std::iter::once(shape).chain(linked).filter_map(|r| structure.representations.get(r)) {
                    for item in &rep.items {
                        out.products.entry(item.entity).or_insert_with(|| name.to_string());
                    }
                }
            }
        }
        match engine::placed(structure) {
            Ok(placed) => {
                for body in placed {
                    for piece in engine::items(ex, body.entity) {
                        out.places.entry(piece).or_default().push(body.transform);
                    }
                }
            }
            Err(e) => notes.push(format!("The assembly is not placed: {e}")),
        }
        out
    }

    fn context(&self, item: u64) -> engine::Context {
        self.unit.get(&item).copied().unwrap_or_default()
    }

    /// What `of` holds for the item, or for the one it belongs to.
    fn find<'a, T>(&self, of: &'a HashMap<u64, T>, item: u64) -> Option<&'a T> {
        of.get(&item).or_else(|| of.get(self.owner.get(&item)?))
    }
}

/// Every placed solid, each read alone: slower, and `CURRENT` says which one it was when the module traps.
fn one_by_one(ex: &Exchange, items: &Items, skipped: &HashSet<u64>) -> engine::Solids {
    let mut out = engine::Solids::default();
    for item in items.owner.keys().copied().collect::<BTreeSet<_>>() {
        if skipped.contains(&item) {
            continue;
        }
        CURRENT.set(item);
        match engine::solid(ex, item, items.context(item)) {
            Ok(solid) => out.solids.push(solid),
            Err(message) => out.failures.push(engine::Failure { item, message }),
        }
    }
    out
}

fn read_text(text: &str, careful: bool, skipped: &HashSet<u64>) -> Result<Model, String> {
    let ex = engine::parse(text)?;
    let mut model = Model::default();
    let structure = engine::structure(&ex).unwrap_or_else(|e| {
        model.notes.push(format!("The product structure is not read: {e}"));
        ProductStructure::default()
    });
    let items = Items::new(&ex, &structure, &mut model.notes);
    let paint = paints(&structure);
    let mut vertices = 0;

    let solids = if careful { one_by_one(&ex, &items, skipped) } else { engine::solids(&ex) };
    // Exporters leave construction solids behind that no product uses. They are not drawn, so nothing is noted about them.
    let placed = |item: u64| items.places.contains_key(&item);
    let only_placed = solids.solids.iter().map(|s| s.item).chain(solids.failures.iter().map(|f| f.item)).any(placed);
    let drawn = |item: u64| !only_placed || placed(item);
    model.notes.extend(skipped.iter().filter(|item| drawn(**item)).map(|item| format!("#{item} is left out: it cannot be read")));
    let mut bodies: Vec<Body> = solids.solids.into_iter().filter(|s| drawn(s.item)).map(Body::from).collect();
    for failure in solids.failures.into_iter().filter(|f| drawn(f.item)) {
        // What can be read of it: a part with a hole in it says more than no part.
        CURRENT.set(failure.item);
        let faces = engine::faces(&ex, failure.item, items.context(failure.item)).unwrap_or_default();
        let all = faces.len();
        let shells: Vec<_> = faces.into_iter().filter_map(|(face, read)| Some((read.ok()?, vec![face]))).collect();
        model.notes.push(format!("#{} is shown with {} of its {all} faces: {}", failure.item, shells.len(), failure.message));
        bodies.push(Body { item: failure.item, name: String::new(), shells });
    }

    for body in &bodies {
        CURRENT.set(body.item);
        let size = size_of(body);
        let own = items.find(&paint, body.item).copied();
        let name = items.find(&items.products, body.item).map(String::as_str).or_else(|| given(&body.name)).or_else(|| items.find(&items.names, body.item).map(String::as_str)).unwrap_or_default();
        // One mesh for each colour. A face's own wins over the solid's.
        let mut groups: BTreeMap<Option<Paint>, Mesh<f64>> = BTreeMap::new();
        for (brep, origin) in &body.shells {
            let (mesh, left_out) = match engine::mesh(brep, (size * CHORD).max(MIN_CHORD), size) {
                Ok(made) => made,
                Err(e) => {
                    model.notes.push(format!("#{} is not drawn: {e}", body.item));
                    continue;
                }
            };
            model.notes.extend(left_out.iter().map(|face| format!("#{}: {face}", body.item)));
            let mut index: BTreeMap<Option<Paint>, Vec<u32>> = BTreeMap::new();
            for (triangle, face) in mesh.triangles.iter().zip(&mesh.tri_face) {
                let key = origin.get(*face as usize).and_then(|id| paint.get(id)).copied().or(own);
                let group = groups.entry(key).or_insert_with(|| Mesh { name: name.to_string(), paint: key, positions: vec![], normals: vec![], indices: vec![] });
                let index = index.entry(key).or_insert_with(|| vec![u32::MAX; mesh.positions.len()]);
                for v in triangle.map(|v| v as usize) {
                    if index[v] == u32::MAX {
                        index[v] = (group.positions.len() / 3) as u32;
                        let (p, n) = (mesh.positions[v], mesh.normals[v]);
                        group.positions.extend([p.x, p.y, p.z]);
                        group.normals.extend([n.x, n.y, n.z]);
                    }
                    group.indices.push(index[v]);
                }
            }
        }
        for place in items.places.get(&body.item).map_or(&[IDENTITY][..], Vec::as_slice) {
            for group in groups.values() {
                vertices += group.positions.len() / 3;
                if vertices > MAX_VERTICES {
                    return Err("The file is too large to show.".into());
                }
                model.meshes.push(group.placed(place));
            }
        }
    }
    CURRENT.set(0);

    // An AP242 file can hold triangles, instead of surfaces or beside them.
    if bodies.is_empty() {
        for item in engine::tessellated_items(&ex) {
            let unit = items.context(item).units.len;
            match engine::tessellated(&ex, item, unit) {
                Ok(t) => model.meshes.push(Mesh {
                    name: items.names.get(&item).cloned().unwrap_or_default(),
                    paint: paint.get(&item).copied(),
                    positions: t.positions.iter().flat_map(|p| [p.x as f32, p.y as f32, p.z as f32]).collect(),
                    normals: vec![],
                    indices: t.triangles.iter().flatten().copied().collect(),
                }),
                Err(e) => model.notes.push(format!("#{item} is left out: {e}")),
            }
        }
    }
    if model.meshes.is_empty() && !model.notes.is_empty() {
        return Err(model.notes.swap_remove(0));
    }
    Ok(model)
}

/// The answer: the length of a JSON head (a `u32`, padded with spaces so that what follows is aligned), the
/// head, and the arrays it counts, in order.
fn lay_out(result: Result<Model, String>) -> Vec<u8> {
    let head = match &result {
        Err(error) => serde_json::json!({ "error": error }),
        Ok(model) => serde_json::json!({
            "notes": model.notes.iter().take(50).collect::<Vec<_>>(),
            "meshes": model.meshes.iter().map(|m| serde_json::json!({
                "name": m.name,
                "color": m.paint.map(|([r, g, b], _)| format!("#{r:02x}{g:02x}{b:02x}")),
                "opacity": m.paint.map_or(1., |(_, o)| f32::from_bits(o)),
                "positions": m.positions.len(), "normals": m.normals.len(), "indices": m.indices.len(),
            })).collect::<Vec<_>>(),
        }),
    };
    let mut head = head.to_string();
    while head.len() % 4 != 0 {
        head.push(' ');
    }
    let mut out = (head.len() as u32).to_le_bytes().to_vec();
    out.extend_from_slice(head.as_bytes());
    if let Ok(model) = result {
        // One mesh at a time leaves as it is copied, so that the peak is not twice the model.
        out.reserve_exact(model.meshes.iter().map(|m| 4 * (m.positions.len() + m.normals.len() + m.indices.len())).sum());
        for m in model.meshes {
            out.extend(m.positions.iter().chain(&m.normals).flat_map(|v| v.to_le_bytes()));
            out.extend(m.indices.iter().flat_map(|v| v.to_le_bytes()));
        }
    }
    out
}

thread_local! {
    /// The file, then the answer.
    static BYTES: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    static SKIPPED: RefCell<HashSet<u64>> = RefCell::new(HashSet::new());
    static CAREFUL: Cell<bool> = const { Cell::new(false) };
    static CURRENT: Cell<u64> = const { Cell::new(0) };
}

/// Room for a file of `bytes` bytes.
#[unsafe(no_mangle)]
pub extern "C" fn alloc(bytes: usize) -> *mut u8 {
    BYTES.with_borrow_mut(|b| {
        *b = vec![0; bytes];
        b.as_mut_ptr()
    })
}

/// Leaves out the solid with this entity id.
#[unsafe(no_mangle)]
pub extern "C" fn skip(item: f64) {
    SKIPPED.with_borrow_mut(|s| s.insert(item as u64));
}

/// Reads the solids one by one, so that `current` can tell which one trapped.
#[unsafe(no_mangle)]
pub extern "C" fn careful() {
    CAREFUL.set(true);
}

/// The solid being read when the module trapped, or 0.
#[unsafe(no_mangle)]
pub extern "C" fn current() -> f64 {
    CURRENT.get() as f64
}

/// Reads the file and returns the length of the answer.
#[unsafe(no_mangle)]
pub extern "C" fn read() -> usize {
    let file = BYTES.take();
    // ISO 10303-21 is ASCII, but files with Latin-1 names are common: only names can be affected.
    let text = String::from_utf8(file).unwrap_or_else(|e| e.into_bytes().iter().map(|b| *b as char).collect());
    let result = SKIPPED.with_borrow(|skipped| read_text(&text, CAREFUL.get(), skipped));
    drop(text);
    let answer = lay_out(result);
    BYTES.replace(answer);
    BYTES.with_borrow(Vec::len)
}

#[unsafe(no_mangle)]
pub extern "C" fn answer() -> *const u8 {
    BYTES.with_borrow(|b| b.as_ptr())
}
