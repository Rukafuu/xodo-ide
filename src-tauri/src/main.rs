// Previne janela de terminal extra no Windows em modo release
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    xodo_studio_lib::run()
}
