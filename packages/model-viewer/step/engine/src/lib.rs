// SPDX-License-Identifier: MIT
//! The entry points of solidcore the reader uses. The kernel's crates are marked mostly unused (Cargo.toml),
//! so this crate compiles what these functions reach, which takes minutes; the reader itself then builds in
//! seconds. Keep generic code and closures of the reader out of here, and calls into solidcore out of there.

use solidcore_ops::pcurve::KernelTrims;
use solidcore_ops::step_assembly::{self, PlacedBody};
pub use solidcore_record::brep::Brep;
pub use solidcore_record::step::p21::Exchange;
pub use solidcore_record::step::product::{BodyKind, Colour, ItemKind, ProductStructure};
pub use solidcore_step::{tessellated::Tessellation, topology::{Failure, Solid, Solids}, units::Context};
pub use solidcore_tess::Mesh;

#[inline(never)]
pub fn parse(text: &str) -> Result<Exchange, String> { solidcore_record::step::p21::parse(text).map_err(|e| e.to_string()) }
#[inline(never)]
pub fn structure(ex: &Exchange) -> Result<ProductStructure, String> { solidcore_record::step::product::read(ex) }
#[inline(never)]
pub fn placed(s: &ProductStructure) -> Result<Vec<PlacedBody>, String> { step_assembly::placed_bodies(s) }
#[inline(never)]
pub fn items(ex: &Exchange, item: u64) -> Vec<u64> { solidcore_step::topology::items(ex, item) }
#[inline(never)]
pub fn context(ex: &Exchange, id: u64) -> Context { solidcore_step::units::context(ex, id) }
#[inline(never)]
pub fn solids(ex: &Exchange) -> Solids { solidcore_step::topology::read_solids_with(ex, &KernelTrims) }
/// One solid, for a file in which another one brings the reader down.
#[inline(never)]
pub fn solid(ex: &Exchange, item: u64, context: Context) -> Result<Solid, String> { solidcore_step::topology::read_solid_with(ex, item, context, &KernelTrims) }
/// Every face of a solid read alone (its entity, and the face or why it cannot be read): what can be shown
/// of a solid that cannot be read whole.
#[inline(never)]
pub fn faces(ex: &Exchange, item: u64, context: Context) -> Result<Vec<(u64, Result<Brep, String>)>, String> {
    Ok(solidcore_step::topology::read_faces_with(ex, item, context, &KernelTrims)?.into_iter().map(|f| (f.face, f.record)).collect())
}
/// The display mesh, and the faces it leaves out.
#[inline(never)]
pub fn mesh(b: &Brep, chord: f64, size: f64) -> Result<(Mesh, Vec<String>), String> {
    let (plan, stats) = solidcore_tess::plan(b, &solidcore_tess::MeshTolerance::display(chord), size).map_err(|e| e.to_string())?;
    let (mesh, refused) = plan.evaluate();
    Ok((mesh, stats.unmeshed.iter().chain(&refused).map(|f| format!("face {}: {}", f.face, f.reason)).collect()))
}
/// The tessellated solids, shells and surface sets of an AP242 file.
#[inline(never)]
pub fn tessellated_items(ex: &Exchange) -> Vec<u64> {
    let mut ids: Vec<u64> = ex.entities.iter().filter(|(_, e)| solidcore_step::tessellated::is_item(e) && !solidcore_step::tessellated::is_piece(e)).map(|(id, _)| *id).collect();
    ids.sort_unstable();
    ids
}
#[inline(never)]
pub fn tessellated(ex: &Exchange, id: u64, len: f64) -> Result<Tessellation, String> { solidcore_step::tessellated::read(ex, id, len) }
