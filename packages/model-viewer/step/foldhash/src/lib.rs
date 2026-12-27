// SPDX-License-Identifier: MIT
//! The hasher hashbrown asks foldhash for, with none of its code: multiply, fold, and mix once more at the end.
//! Not seeded: a map here lives for one file, which can at worst make its own reading slow.
#![no_std]
pub mod fast {
    use core::hash::{BuildHasher, Hasher};
    #[derive(Clone, Copy, Debug, Default)]
    pub struct RandomState;
    #[derive(Clone, Copy, Debug)]
    pub struct State(u64);
    impl BuildHasher for RandomState {
        type Hasher = State;
        fn build_hasher(&self) -> State { State(0x243f_6a88_85a3_08d3) }
    }
    impl State {
        fn mix(&mut self, x: u64) {
            let p = u128::from(self.0 ^ x) * 0x9e37_79b9_7f4a_7c15;
            self.0 = (p as u64) ^ ((p >> 64) as u64);
        }
    }
    impl Hasher for State {
        fn write(&mut self, bytes: &[u8]) {
            for c in bytes.chunks(8) { let mut b = [0; 8]; b[..c.len()].copy_from_slice(c); self.mix(u64::from_le_bytes(b)); }
        }
        fn write_u32(&mut self, x: u32) { self.mix(u64::from(x)); }
        fn write_u64(&mut self, x: u64) { self.mix(x); }
        fn write_usize(&mut self, x: usize) { self.mix(x as u64); }
        fn finish(&self) -> u64 { let x = self.0; let x = (x ^ (x >> 32)).wrapping_mul(0xd6e8_feb8_6659_fd93); x ^ (x >> 32) }
    }
}
