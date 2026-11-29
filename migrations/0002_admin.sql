-- Initial manager account. Password: ChangeMe123 (change it after first login)
INSERT INTO users (name, email, password_hash, role) VALUES ('Administrator', 'admin@wealthpharma.example', 'pbkdf2$100000$9a4beebea384c3bbef211c062fb46aca$bd01d6604148ca9b4a63929c5f269c0ba01ca0fc27ed3deedfdf36838c471b06', 'MANAGER');
