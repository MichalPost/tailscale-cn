use std::fs;
use std::path::Path;

const BSD_LICENSE_FALLBACK: &str = "\
BSD 3-Clause License — Tailscale Open Source Components

Copyright (c) Tailscale Inc & AUTHORS
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.
3. Neither the name of the copyright holder nor the names of its
   contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS \"AS IS\"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED.
";

fn main() {
    let kernel_dir = Path::new("resources/kernel");
    let license_file = kernel_dir.join("LICENSE-TAILSCALE.txt");
    if !license_file.exists() {
        let _ = fs::create_dir_all(kernel_dir);
        let _ = fs::write(&license_file, BSD_LICENSE_FALLBACK);
    }
    tauri_build::build()
}
