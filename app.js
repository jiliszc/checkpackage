/**
 * 压缩包文件编辑器 - 完整逻辑
 * 使用新的 tar 构建方法，确保格式正确
 */

(function() {
    'use strict';

    console.log('🚀 应用启动中...');

    // ================================================================
    //  配置
    // ================================================================

    const CONFIG = {
        validExtensions: ['.s19', '.hex'],
        fileTypes: {
            flashdriver: {
                patterns: [
                    /flash[-_]?driver/i,
                    /fd_/i,
                    /_fd\./i,
                    /bootloader/i,
                    /bl_/i,
                    /_flashdriver_/i
                ],
                label: 'Flash Driver',
                icon: '🚀',
                cssClass: 'flashdriver',
                renameTag: '_flashdriver_'
            },
            app: {
                patterns: [
                    /app/i,
                    /application/i,
                    /firmware/i,
                    /fw_/i,
                    /_fw\./i,
                    /_app_/i
                ],
                label: 'Application',
                icon: '📱',
                cssClass: 'app',
                renameTag: '_app_'
            },
            cal: {
                patterns: [
                    /cal/i,
                    /calibration/i,
                    /cal_/i,
                    /_cal\./i,
                    /caldata/i,
                    /_cal_/i
                ],
                label: 'Calibration',
                icon: '🔧',
                cssClass: 'cal',
                renameTag: '_cal_'
            }
        },
        otherType: {
            label: '未分类',
            icon: '❓',
            cssClass: 'other',
            renameTag: ''
        },
        iconMap: {
            's19': '📦', 'hex': '🔢', 'bin': '💾', 'elf': '⚙️',
            'txt': '📄', 'cfg': '⚙️', 'xml': '📋', 'json': '📊'
        },
        allowedExtensions: ['.tar.gz', '.tgz']
    };

    // ================================================================
    //  工具函数
    // ================================================================

    function formatSize(bytes) {
        if (bytes === 0) return '0 B';
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }

    function isValidFileExtension(filename) {
        const ext = filename.toLowerCase();
        return CONFIG.validExtensions.some(valid => ext.endsWith(valid));
    }

    function getFileExtension(filename) {
        const lastDot = filename.lastIndexOf('.');
        if (lastDot === -1) return '';
        return filename.substring(lastDot).toLowerCase();
    }

    function getFileNameWithoutExt(filename) {
        const lastDot = filename.lastIndexOf('.');
        if (lastDot === -1) return filename;
        return filename.substring(0, lastDot);
    }

    function normalizeFileExtension(filename) {
        const ext = getFileExtension(filename);
        if (ext && CONFIG.validExtensions.includes(ext)) {
            return filename;
        }
        const upperExt = ext.toUpperCase();
        if (CONFIG.validExtensions.some(v => v.toUpperCase() === upperExt)) {
            const nameWithoutExt = getFileNameWithoutExt(filename);
            return nameWithoutExt + ext.toLowerCase();
        }
        return filename;
    }

    function detectFileType(filename) {
        const name = filename.toLowerCase();
        for (const [typeKey, typeConfig] of Object.entries(CONFIG.fileTypes)) {
            for (const pattern of typeConfig.patterns) {
                if (pattern.test(name)) {
                    return typeKey;
                }
            }
        }
        return 'other';
    }

    function getFileIcon(filename) {
        const ext = getFileExtension(filename);
        return CONFIG.iconMap[ext.replace('.', '')] || '📄';
    }

    function isValidFile(file) {
        return CONFIG.allowedExtensions.some(ext => file.name.endsWith(ext));
    }

    function generateNewFilename(filename, typeKey) {
        if (typeKey === 'other') {
            return normalizeFileExtension(filename);
        }
        
        const typeConfig = CONFIG.fileTypes[typeKey];
        if (!typeConfig) return normalizeFileExtension(filename);
        
        const tag = typeConfig.renameTag;
        if (!tag) return normalizeFileExtension(filename);
        
        const nameWithoutExt = getFileNameWithoutExt(filename);
        const ext = getFileExtension(filename);
        
        if (nameWithoutExt.includes(tag)) {
            return nameWithoutExt + ext;
        }
        
        let cleanName = nameWithoutExt;
        for (const [key, config] of Object.entries(CONFIG.fileTypes)) {
            if (key !== typeKey && config.renameTag) {
                cleanName = cleanName.replace(config.renameTag, '');
            }
        }
        
        return cleanName + tag + ext;
    }

    // ================================================================
    //  调试日志
    // ================================================================

    function addDebug(message) {
        const debugContent = document.getElementById('debugContent');
        if (debugContent) {
            const time = new Date().toLocaleTimeString();
            debugContent.innerHTML += `[${time}] ${message}\n`;
            debugContent.scrollTop = debugContent.scrollHeight;
        }
        console.log(message);
    }

    // ================================================================
    //  Tar 解压器
    // ================================================================

    function parseTar(data) {
        const files = [];
        let offset = 0;
        const decoder = new TextDecoder('utf-8');

        addDebug('📂 开始解析 tar 数据，大小: ' + data.length);

        while (offset < data.length) {
            let isZeroBlock = true;
            for (let i = 0; i < 512 && offset + i < data.length; i++) {
                if (data[offset + i] !== 0) {
                    isZeroBlock = false;
                    break;
                }
            }
            if (isZeroBlock) {
                addDebug('📌 到达 tar 末尾 (零块)');
                break;
            }

            const header = data.subarray(offset, offset + 512);

            let nameBytes = [];
            for (let i = 0; i < 100; i++) {
                if (header[i] === 0) break;
                nameBytes.push(header[i]);
            }
            const name = decoder.decode(new Uint8Array(nameBytes)).trim();
            if (!name) {
                addDebug('⚠️ 跳过空文件名');
                break;
            }

            let sizeStr = '';
            for (let i = 124; i < 124 + 12; i++) {
                if (header[i] === 0) break;
                if (header[i] >= 48 && header[i] <= 57) {
                    sizeStr += String.fromCharCode(header[i]);
                }
            }
            const size = parseInt(sizeStr, 8) || 0;

            const typeFlag = header[156];
            const isDirectory = typeFlag === 53 || typeFlag === 0x35;

            const dataStart = offset + 512;
            const dataSize = Math.ceil(size / 512) * 512;
            const dataEnd = dataStart + dataSize;

            if (!isDirectory && size > 0) {
                const fileData = data.subarray(dataStart, dataStart + size);
                let filename = name.split('/').pop();
                
                const normalizedFilename = normalizeFileExtension(filename);
                const hasValidExt = isValidFileExtension(normalizedFilename);
                const type = detectFileType(normalizedFilename);
                const typeConfig = CONFIG.fileTypes[type] || CONFIG.otherType;

                const fileInfo = {
                    name: normalizedFilename,
                    originalName: filename,
                    path: name,
                    size: size,
                    data: fileData,
                    type: type,
                    typeLabel: typeConfig.label,
                    typeIcon: typeConfig.icon,
                    typeClass: typeConfig.cssClass,
                    icon: getFileIcon(normalizedFilename),
                    isManuallyClassified: false,
                    needsClassification: type === 'other',
                    isValidExtension: hasValidExt
                };

                files.push(fileInfo);
                const extInfo = hasValidExt ? '✅' : '⚠️ 无效后缀';
                addDebug(`📄 发现: ${normalizedFilename} (${type}) ${formatSize(size)} ${extInfo}`);
            }

            offset = dataEnd;
        }

        addDebug(`✅ 解析完成，共 ${files.length} 个文件`);
        return files;
    }

    async function extractTarGz(arrayBuffer) {
        addDebug('📦 开始解压...');
        const gzipData = new Uint8Array(arrayBuffer);
        let tarData;

        try {
            addDebug('🔓 解压 gzip...');
            tarData = pako.ungzip(gzipData);
            addDebug('✅ gzip 解压成功，大小: ' + tarData.length);
        } catch (e) {
            addDebug('⚠️ gzip 解压失败: ' + e.message);
            tarData = gzipData;
        }

        return parseTar(tarData);
    }

    // ================================================================
    //  Tar 打包器 - 使用 Uint8Array 拼接方式
    // ================================================================

    function createTarBuffer(filesData) {
        addDebug('📦 开始打包 tar，文件数: ' + filesData.length);
        
        if (filesData.length === 0) {
            addDebug('⚠️ 没有文件可打包');
            return new Uint8Array(0);
        }

        // 清理文件名
        const cleanEntries = [];
        for (const file of filesData) {
            let fileName = file.name;
            if (fileName.includes('/')) fileName = fileName.split('/').pop();
            if (fileName.includes('\\')) fileName = fileName.split('\\').pop();
            
            if (fileName.endsWith('_classified.tar.gz') || fileName.endsWith('.tar')) {
                addDebug(`⏭️ 跳过已打包文件: ${fileName}`);
                continue;
            }
            
            const fileData = file.data;
            const size = fileData.length;
            
            if (!fileData || size === 0) {
                addDebug(`⚠️ 跳过空文件: ${fileName}`);
                continue;
            }
            
            cleanEntries.push({
                name: fileName,
                data: fileData,
                size: size
            });
            
            addDebug(`📦 准备打包: ${fileName} (${formatSize(size)})`);
        }

        if (cleanEntries.length === 0) {
            addDebug('⚠️ 没有有效的文件可打包');
            return new Uint8Array(0);
        }

        // 使用数组收集所有数据块
        const chunks = [];
        const encoder = new TextEncoder();

        for (const entry of cleanEntries) {
            // 1. 创建文件头 (512字节)
            const header = new Uint8Array(512);
            header.fill(0);
            
            // 文件名 (100字节)
            const nameBytes = encoder.encode(entry.name);
            const nameLen = Math.min(nameBytes.length, 100);
            header.set(nameBytes.subarray(0, nameLen), 0);
            
            // 文件模式 (8字节) - 0644
            const mode = '0000644';
            for (let i = 0; i < 8; i++) {
                header[100 + i] = mode.charCodeAt(i);
            }
            
            // 用户ID (8字节)
            const uid = '0000000';
            for (let i = 0; i < 8; i++) {
                header[108 + i] = uid.charCodeAt(i);
            }
            
            // 组ID (8字节)
            const gid = '0000000';
            for (let i = 0; i < 8; i++) {
                header[116 + i] = gid.charCodeAt(i);
            }
            
            // 文件大小 (12字节) - 八进制
            const sizeStr = entry.size.toString(8).padStart(11, '0');
            for (let i = 0; i < 11; i++) {
                header[124 + i] = sizeStr.charCodeAt(i);
            }
            // 第12字节是空字符 (已经是0)
            
            // 修改时间 (12字节)
            const mtime = '00000000000';
            for (let i = 0; i < 11; i++) {
                header[136 + i] = mtime.charCodeAt(i);
            }
            
            // 类型标志 - 普通文件 '0'
            header[156] = 48;
            
            // 校验和字段 (148-155) - 先填空格
            for (let i = 148; i < 156; i++) {
                header[i] = 32; // 空格
            }
            
            // UStar 标识
            const ustar = 'ustar';
            for (let i = 0; i < 5; i++) {
                header[257 + i] = ustar.charCodeAt(i);
            }
            header[262] = 0;
            header[263] = 48;
            header[264] = 48;
            
            // 计算校验和
            let checksum = 0;
            for (let i = 0; i < 512; i++) {
                checksum += header[i];
            }
            
            // 将校验和写入 (6位八进制)
            const checksumStr = checksum.toString(8).padStart(6, '0');
            for (let i = 0; i < 6; i++) {
                header[148 + i] = checksumStr.charCodeAt(i);
            }
            header[154] = 0;  // 空字符
            header[155] = 32; // 空格
            
            // 添加到 chunks
            chunks.push(header);
            chunks.push(entry.data);
            
            // 对齐到512字节
            const paddingSize = (512 - (entry.size % 512)) % 512;
            if (paddingSize > 0) {
                chunks.push(new Uint8Array(paddingSize));
            }
            
            addDebug(`📦 已打包: ${entry.name} (${formatSize(entry.size)})`);
        }

        // 末尾两个零块
        chunks.push(new Uint8Array(1024));

        // 合并所有 chunks
        let totalLength = 0;
        for (const chunk of chunks) {
            totalLength += chunk.length;
        }
        
        const result = new Uint8Array(totalLength);
        let offset = 0;
        for (const chunk of chunks) {
            result.set(chunk, offset);
            offset += chunk.length;
        }

        addDebug(`✅ 打包完成，共 ${cleanEntries.length} 个文件，总大小: ${formatSize(totalLength)}`);
        
        // 打印 tar 头用于调试
        if (result.length > 100) {
            const preview = result.slice(0, 100);
            addDebug(`📋 tar 头前20字节: ${Array.from(preview.slice(0, 20)).map(b => b.toString(16).padStart(2, '0')).join(' ')}`);
            // 检查文件名是否正确
            const decoder = new TextDecoder();
            const fileName = decoder.decode(preview.slice(0, 20)).replace(/\0/g, '');
            addDebug(`📋 文件名: "${fileName}"`);
        }
        
        return result;
    }

    // ================================================================
    //  文件系统操作
    // ================================================================

    async function readAllFilesFromDirectory(dirHandle) {
        const filesData = [];
        addDebug(`📁 从目录读取文件: ${dirHandle.name}`);
        
        try {
            const entries = [];
            for await (const entry of dirHandle.values()) {
                entries.push(entry);
            }
            
            for (const entry of entries) {
                if (entry.kind === 'file') {
                    const fileHandle = entry;
                    let fileName = fileHandle.name;
                    
                    if (fileName.endsWith('_classified.tar.gz')) {
                        addDebug(`⏭️ 跳过已打包文件: ${fileName}`);
                        continue;
                    }
                    
                    if (fileName.endsWith('.tar')) {
                        addDebug(`⏭️ 跳过 .tar 文件: ${fileName}`);
                        continue;
                    }
                    
                    if (fileName.includes('/')) fileName = fileName.split('/').pop();
                    if (fileName.includes('\\')) fileName = fileName.split('\\').pop();
                    
                    try {
                        const file = await fileHandle.getFile();
                        const arrayBuffer = await file.arrayBuffer();
                        const fileData = new Uint8Array(arrayBuffer);
                        
                        if (fileData.length > 0) {
                            filesData.push({
                                name: fileName,
                                data: fileData,
                                size: fileData.length
                            });
                            addDebug(`📄 读取文件: ${fileName} (${formatSize(fileData.length)})`);
                        }
                    } catch (e) {
                        addDebug(`⚠️ 读取文件失败: ${fileName} - ${e.message}`);
                    }
                }
            }
        } catch (e) {
            addDebug(`⚠️ 读取目录失败: ${e.message}`);
        }
        
        addDebug(`✅ 从目录读取了 ${filesData.length} 个文件`);
        return filesData;
    }

    async function saveFileToDirectory(dirHandle, fileName, fileData) {
        try {
            addDebug(`💾 保存: ${fileName} (${formatSize(fileData.length)})`);
            const fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
            const writable = await fileHandle.createWritable();
            await writable.write(fileData);
            await writable.close();
            addDebug(`✅ 保存成功: ${fileName}`);
            return fileHandle;
        } catch (e) {
            addDebug(`⚠️ 保存失败: ${fileName} - ${e.message}`);
            throw e;
        }
    }

    async function renameFileInDirectory(dirHandle, oldName, newName) {
        try {
            const oldFileHandle = await dirHandle.getFileHandle(oldName);
            const file = await oldFileHandle.getFile();
            const arrayBuffer = await file.arrayBuffer();
            const fileData = new Uint8Array(arrayBuffer);
            
            await saveFileToDirectory(dirHandle, newName, fileData);
            await dirHandle.removeEntry(oldName);
            
            addDebug(`🔄 重命名: ${oldName} → ${newName}`);
            return true;
        } catch (e) {
            addDebug(`⚠️ 重命名失败: ${oldName} → ${newName} - ${e.message}`);
            return false;
        }
    }

    // ================================================================
    //  UI 控制器
    // ================================================================

    class FileBrowser {
        constructor() {
            this.files = [];
            this.filteredFiles = [];
            this.currentSearch = '';
            this.isProcessing = false;
            this.pendingClassify = null;
            this.originalFilename = '';
            this.extractDirHandle = null;
            this.isExtracted = false;
            this.uploadedFileData = null;

            this.el = {};
            this.cacheElements();
            this.bindEvents();

            addDebug('✅ 文件浏览器已启动');
            addDebug('📌 有效后缀: .s19, .hex');
            addDebug('📌 标识格式: _flashdriver_, _app_, _cal_');
        }

        cacheElements() {
            const ids = [
                'uploadArea', 'fileInput', 'uploadBtn', 'loading', 'loadingText',
                'stats', 'filesContainer', 'searchBox', 'searchInput',
                'fileInfo', 'infoFilename', 'infoTotal', 'infoValid', 'infoInvalid',
                'previewBtn', 'resetBtn',
                'flashdriverCount', 'appCount', 'calCount', 'otherCount', 'invalidCount',
                'flashdriverBadge', 'appBadge', 'calBadge', 'otherBadge', 'invalidBadge',
                'flashdriverList', 'appList', 'calList', 'otherList', 'invalidList',
                'classifyModal', 'modalFileName', 'modalFileExt', 'modalClose',
                'debugContent',
                'previewSection', 'previewList', 'previewCount',
                'confirmDownloadBtn', 'cancelPreviewBtn'
            ];

            ids.forEach(id => {
                this.el[id] = document.getElementById(id);
            });

            this.el.typeOptions = document.querySelectorAll('.type-option');
        }

        bindEvents() {
            const { uploadArea, fileInput, searchInput, resetBtn, previewBtn, modalClose } = this.el;

            uploadArea.addEventListener('click', (e) => {
                if (e.target.tagName !== 'INPUT' && e.target.id !== 'uploadBtn') {
                    fileInput.click();
                }
            });

            this.el.uploadBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                fileInput.click();
            });

            fileInput.addEventListener('change', (e) => {
                addDebug('📁 文件选择事件触发');
                if (e.target.files.length > 0) {
                    this.handleFile(e.target.files[0]);
                }
                fileInput.value = '';
            });

            uploadArea.addEventListener('dragover', (e) => {
                e.preventDefault();
                uploadArea.classList.add('dragover');
            });

            uploadArea.addEventListener('dragleave', (e) => {
                e.preventDefault();
                uploadArea.classList.remove('dragover');
            });

            uploadArea.addEventListener('drop', (e) => {
                e.preventDefault();
                uploadArea.classList.remove('dragover');
                if (e.dataTransfer.files.length > 0) {
                    this.handleFile(e.dataTransfer.files[0]);
                }
            });

            let searchTimer;
            searchInput.addEventListener('input', (e) => {
                clearTimeout(searchTimer);
                searchTimer = setTimeout(() => {
                    this.currentSearch = e.target.value.trim().toLowerCase();
                    this.renderFiles();
                }, 300);
            });

            resetBtn.addEventListener('click', () => {
                this.reset();
            });

            previewBtn.addEventListener('click', () => {
                this.showPreview();
            });

            this.el.confirmDownloadBtn.addEventListener('click', () => {
                this.confirmPackAndSave();
            });

            this.el.cancelPreviewBtn.addEventListener('click', () => {
                this.cancelPreview();
            });

            modalClose.addEventListener('click', () => {
                this.closeModal();
            });

            this.el.classifyModal.addEventListener('click', (e) => {
                if (e.target === this.el.classifyModal) {
                    this.closeModal();
                }
            });

            this.el.typeOptions.forEach(btn => {
                btn.addEventListener('click', (e) => {
                    const type = btn.dataset.type;
                    this.classifyFile(type);
                });
            });
        }

        // ============================================================
        //  核心流程
        // ============================================================

        async handleFile(file) {
            addDebug('📁 处理文件: ' + file.name + ' (' + formatSize(file.size) + ')');

            if (this.isProcessing) {
                addDebug('⏳ 正在处理中，请稍候');
                return;
            }

            if (!isValidFile(file)) {
                alert('⚠️ 请上传 .tar.gz 或 .tgz 格式的文件');
                return;
            }

            this.isProcessing = true;
            this.showLoading(true);
            this.hideResults();
            this.originalFilename = file.name.replace(/\.(tar\.gz|tgz)$/, '');
            this.isExtracted = false;
            this.extractDirHandle = null;

            try {
                addDebug('📖 读取文件...');
                const arrayBuffer = await file.arrayBuffer();
                this.uploadedFileData = new Uint8Array(arrayBuffer);
                addDebug('📊 文件读取完成，大小: ' + this.uploadedFileData.length);

                const files = await extractTarGz(this.uploadedFileData);
                
                if (files.length === 0) {
                    addDebug('⚠️ 压缩包中没有找到文件');
                    alert('⚠️ 压缩包中没有找到文件');
                    this.showLoading(false);
                    this.isProcessing = false;
                    return;
                }

                this.files = files;
                this.filteredFiles = files;
                this.currentSearch = '';

                addDebug('🎨 开始渲染界面...');
                this.showFileInfo(file, files);
                this.renderStats(files);
                this.renderFiles();
                this.showResults();

                addDebug(`✅ 解析完成！共 ${files.length} 个文件`);

            } catch (error) {
                addDebug('❌ 错误: ' + error.message);
                console.error(error);
                alert('❌ 解析失败: ' + error.message);
            } finally {
                this.showLoading(false);
                this.isProcessing = false;
            }
        }

        // ============================================================
        //  选择解压目录
        // ============================================================

        async selectExtractDirectory() {
            addDebug('📁 请选择解压目录...');

            if (this.files.length === 0) {
                addDebug('⚠️ 没有文件可解压');
                alert('⚠️ 没有文件可解压');
                return;
            }

            if (!this.uploadedFileData) {
                addDebug('⚠️ 没有上传的文件数据');
                alert('⚠️ 请先上传文件');
                return;
            }

            try {
                if (!('showDirectoryPicker' in window)) {
                    addDebug('⚠️ 浏览器不支持选择文件夹');
                    alert('⚠️ 您的浏览器不支持选择文件夹功能，请使用 Chrome 86+');
                    return;
                }

                const rootDirHandle = await window.showDirectoryPicker({
                    mode: 'readwrite'
                });

                addDebug(`📁 已选择根目录: ${rootDirHandle.name}`);

                const subDirName = this.originalFilename;
                let targetDir;
                
                try {
                    targetDir = await rootDirHandle.getDirectoryHandle(subDirName, { create: false });
                    addDebug(`📁 使用已存在的目录: ${subDirName}`);
                    
                    const overwrite = confirm(`目录 "${subDirName}" 已存在，是否覆盖其中的文件？\n点击"确定"覆盖，点击"取消"选择其他目录。`);
                    if (!overwrite) {
                        addDebug('❌ 用户取消覆盖');
                        return;
                    }
                } catch (e) {
                    targetDir = await rootDirHandle.getDirectoryHandle(subDirName, { create: true });
                    addDebug(`📁 创建新目录: ${subDirName}`);
                }

                // 清空目标目录中的旧文件
                try {
                    for await (const entry of targetDir.values()) {
                        if (entry.kind === 'file') {
                            const fileName = entry.name;
                            if (!fileName.endsWith('_classified.tar.gz') && !fileName.endsWith('.tar')) {
                                await targetDir.removeEntry(fileName);
                                addDebug(`🗑️ 删除旧文件: ${fileName}`);
                            }
                        }
                    }
                } catch (e) {
                    addDebug(`⚠️ 清空目录失败: ${e.message}`);
                }

                let savedCount = 0;
                for (const file of this.files) {
                    try {
                        const fileName = file.name;
                        await saveFileToDirectory(targetDir, fileName, file.data);
                        savedCount++;
                    } catch (e) {
                        addDebug(`⚠️ 保存失败: ${file.name} - ${e.message}`);
                    }
                }

                this.isExtracted = true;
                this.extractDirHandle = targetDir;
                addDebug(`✅ 已解压 ${savedCount} 个文件到: ${targetDir.name}`);
                
                const dirFiles = await readAllFilesFromDirectory(targetDir);
                if (dirFiles.length > 0) {
                    const newFiles = [];
                    for (const dirFile of dirFiles) {
                        if (dirFile.name.endsWith('_classified.tar.gz')) continue;
                        if (dirFile.name.endsWith('.tar')) continue;
                        
                        const type = detectFileType(dirFile.name);
                        const typeConfig = CONFIG.fileTypes[type] || CONFIG.otherType;
                        newFiles.push({
                            name: dirFile.name,
                            originalName: dirFile.name,
                            path: dirFile.name,
                            size: dirFile.size,
                            data: dirFile.data,
                            type: type,
                            typeLabel: typeConfig.label,
                            typeIcon: typeConfig.icon,
                            typeClass: typeConfig.cssClass,
                            icon: getFileIcon(dirFile.name),
                            isManuallyClassified: false,
                            needsClassification: type === 'other',
                            isValidExtension: isValidFileExtension(dirFile.name)
                        });
                    }
                    if (newFiles.length > 0) {
                        this.files = newFiles;
                        this.filteredFiles = newFiles;
                        this.renderStats(newFiles);
                        this.renderFiles();
                        this.updateFileInfo();
                    }
                }
                
                alert(`✅ 已解压 ${savedCount} 个文件到:\n${rootDirHandle.name}/${subDirName}`);

            } catch (err) {
                if (err.name === 'AbortError' || err.message?.includes('abort')) {
                    addDebug('❌ 用户取消了选择');
                    return;
                }
                addDebug('❌ 选择目录失败: ' + err.message);
                alert('选择目录失败: ' + err.message);
            }
        }

        // ============================================================
        //  手动分类
        // ============================================================

        openClassifyModal(file) {
            if (!this.isExtracted || !this.extractDirHandle) {
                alert('⚠️ 请先解压文件到本地');
                return;
            }
            this.pendingClassify = file;
            this.el.modalFileName.textContent = '📄 ' + file.name;
            const ext = getFileExtension(file.name);
            this.el.modalFileExt.textContent = '扩展名: ' + (ext || '无');
            this.el.classifyModal.classList.add('show');
        }

        closeModal() {
            this.el.classifyModal.classList.remove('show');
            this.pendingClassify = null;
        }

        async classifyFile(type) {
            if (!this.pendingClassify) {
                addDebug('⚠️ 没有待分类的文件');
                return;
            }

            const file = this.pendingClassify;
            const oldName = file.name;
            addDebug(`🏷️ 分类文件: ${oldName} → ${type}`);

            const newName = generateNewFilename(file.originalName, type);
            
            if (newName !== file.name) {
                if (this.isExtracted && this.extractDirHandle) {
                    const success = await renameFileInDirectory(this.extractDirHandle, file.name, newName);
                    if (success) {
                        addDebug(`🔄 重命名成功: ${file.name} → ${newName}`);
                        file.name = newName;
                        file.originalName = newName;
                        file.type = type;
                        const typeConfig = CONFIG.fileTypes[type] || CONFIG.otherType;
                        file.typeLabel = typeConfig.label;
                        file.typeIcon = typeConfig.icon;
                        file.typeClass = typeConfig.cssClass;
                        file.isManuallyClassified = true;
                        file.needsClassification = false;
                        file.isValidExtension = isValidFileExtension(newName);
                        
                        try {
                            const fileHandle = await this.extractDirHandle.getFileHandle(newName);
                            const fileObj = await fileHandle.getFile();
                            const arrayBuffer = await fileObj.arrayBuffer();
                            file.data = new Uint8Array(arrayBuffer);
                            file.size = arrayBuffer.byteLength;
                        } catch (e) {
                            addDebug(`⚠️ 重新读取文件失败: ${e.message}`);
                        }
                    }
                }
            }

            this.closeModal();
            this.renderStats(this.files);
            this.renderFiles();
            this.updateFileInfo();
        }

        // ============================================================
        //  预览打包
        // ============================================================

        showPreview() {
            addDebug('👁️ 显示打包预览...');
            
            if (!this.isExtracted || !this.extractDirHandle) {
                addDebug('⚠️ 请先解压文件到本地');
                alert('⚠️ 请先点击"选择解压目录"解压文件');
                return;
            }

            const files = this.files;
            if (files.length === 0) {
                addDebug('⚠️ 没有文件可预览');
                return;
            }

            this.el.previewSection.style.display = 'block';
            this.el.previewCount.textContent = files.length + ' 个文件';

            let listHtml = '';
            files.forEach((file) => {
                const ext = getFileExtension(file.name);
                const isValid = file.isValidExtension;
                const isClassified = file.isManuallyClassified;
                
                let statusText = '';
                let statusClass = '';
                if (!isValid) {
                    statusText = '⚠️ 无效后缀';
                    statusClass = 'invalid';
                } else if (isClassified) {
                    statusText = '✅ 已标记';
                    statusClass = 'classified';
                } else if (file.type !== 'other') {
                    statusText = '✅ 自动识别';
                    statusClass = 'valid';
                } else {
                    statusText = '❓ 未分类';
                    statusClass = 'invalid';
                }

                listHtml += `
                    <div class="preview-item">
                        <span class="preview-icon">${file.icon}</span>
                        <span class="preview-name">${file.name}</span>
                        <span class="preview-size">${formatSize(file.size)}</span>
                        <span class="preview-status ${statusClass}">${statusText}</span>
                    </div>
                `;
            });

            this.el.previewList.innerHTML = listHtml;

            setTimeout(() => {
                this.el.previewSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 100);
        }

        // ============================================================
        //  确认打包
        // ============================================================

        async confirmPackAndSave() {
            addDebug('✅ 确认打包...');
            this.el.previewSection.style.display = 'none';

            if (!this.isExtracted || !this.extractDirHandle) {
                addDebug('⚠️ 请先解压文件到本地');
                alert('⚠️ 请先点击"选择解压目录"解压文件');
                return;
            }

            const unclassified = this.files.filter(f => f.needsClassification);
            if (unclassified.length > 0) {
                const confirm = window.confirm(`有 ${unclassified.length} 个文件未分类，是否继续打包？`);
                if (!confirm) return;
            }

            await this.packAndSave();
        }

        // ============================================================
        //  打包并保存
        // ============================================================

        async packAndSave() {
            addDebug('📦 开始从目录读取文件并打包...');

            try {
                // 1. 从目录读取所有文件
                const dirFiles = await readAllFilesFromDirectory(this.extractDirHandle);
                
                if (dirFiles.length === 0) {
                    addDebug('⚠️ 目录中没有文件可打包');
                    alert('⚠️ 目录中没有文件可打包');
                    return;
                }

                addDebug(`📋 从目录读取到 ${dirFiles.length} 个文件:`);
                dirFiles.forEach((f, i) => {
                    addDebug(`  ${i+1}. ${f.name} (${formatSize(f.data.length)})`);
                });

                // 2. 创建 tar 数据
                const tarBuffer = createTarBuffer(dirFiles);
                
                if (tarBuffer.length === 0) {
                    addDebug('⚠️ 打包失败：没有有效数据');
                    alert('打包失败：没有有效数据');
                    return;
                }
                
                addDebug(`📦 tar 数据大小: ${formatSize(tarBuffer.length)}`);
                
                // 3. gzip 压缩
                const gzipData = pako.gzip(tarBuffer);
                addDebug(`🗜️ gzip 压缩完成，大小: ${formatSize(gzipData.length)}`);
                
                // 4. 保存为 .tar.gz
                const filename = this.originalFilename + '_classified.tar.gz';
                addDebug(`📝 保存文件名: ${filename}`);
                
                await saveFileToDirectory(this.extractDirHandle, filename, gzipData);
                
                // 5. 验证
                try {
                    const verifyHandle = await this.extractDirHandle.getFileHandle(filename);
                    const verifyFile = await verifyHandle.getFile();
                    addDebug(`✅ 验证: ${filename} 存在，大小: ${formatSize(verifyFile.size)}`);
                } catch (e) {
                    addDebug(`⚠️ 验证失败: ${e.message}`);
                }
                
                addDebug('📋 目录内容:');
                for await (const entry of this.extractDirHandle.values()) {
                    if (entry.kind === 'file') {
                        const file = await entry.getFile();
                        addDebug(`  - ${entry.name} (${formatSize(file.size)})`);
                    }
                }
                
                alert(`✅ 打包完成!\n文件已保存到:\n${this.extractDirHandle.name}/${filename}\n\n请使用 tar -xzvf 解压验证。`);
                
            } catch (error) {
                addDebug('❌ 打包失败: ' + error.message);
                console.error(error);
                alert('打包失败: ' + error.message);
            }
        }

        cancelPreview() {
            addDebug('❌ 取消预览');
            this.el.previewSection.style.display = 'none';
        }

        // ============================================================
        //  渲染方法
        // ============================================================

        renderStats(files) {
            const counts = { flashdriver: 0, app: 0, cal: 0, other: 0, invalid: 0 };
            files.forEach(f => {
                if (!f.isValidExtension) {
                    counts.invalid++;
                }
                if (counts.hasOwnProperty(f.type)) {
                    counts[f.type]++;
                } else {
                    counts.other++;
                }
            });

            this.el.flashdriverCount.textContent = counts.flashdriver;
            this.el.appCount.textContent = counts.app;
            this.el.calCount.textContent = counts.cal;
            this.el.otherCount.textContent = counts.other;
            this.el.invalidCount.textContent = counts.invalid;

            this.el.flashdriverBadge.textContent = counts.flashdriver;
            this.el.appBadge.textContent = counts.app;
            this.el.calBadge.textContent = counts.cal;
            this.el.otherBadge.textContent = counts.other;
            this.el.invalidBadge.textContent = counts.invalid;
        }

        renderFiles() {
            const search = this.currentSearch;
            let files = this.files;

            if (search) {
                files = files.filter(f => f.name.toLowerCase().includes(search));
            }
            this.filteredFiles = files;

            const groups = { flashdriver: [], app: [], cal: [], other: [], invalid: [] };
            files.forEach(f => {
                if (!f.isValidExtension) {
                    groups.invalid.push(f);
                } else if (groups.hasOwnProperty(f.type)) {
                    groups[f.type].push(f);
                } else {
                    groups.other.push(f);
                }
            });

            this.renderFileList('flashdriverList', groups.flashdriver, false);
            this.renderFileList('appList', groups.app, false);
            this.renderFileList('calList', groups.cal, false);
            this.renderFileList('otherList', groups.other, true);
            this.renderFileList('invalidList', groups.invalid, false);
        }

        renderFileList(containerId, files, showClassifyBtn = false) {
            const container = this.el[containerId];
            if (!container) return;

            if (files.length === 0) {
                container.innerHTML = '<div class="file-empty">📭 暂无文件</div>';
                return;
            }

            container.innerHTML = files.map((file) => {
                const actualIndex = this.files.indexOf(file);
                const ext = getFileExtension(file.name);
                const validTag = file.isValidExtension ? 
                    `<span class="file-valid valid">✅ ${ext}</span>` : 
                    `<span class="file-valid invalid">⚠️ 无效: ${ext || '无后缀'}</span>`;
                
                return `
                    <div class="file-item ${file.typeClass}">
                        <span class="file-icon">${file.icon}</span>
                        <span class="file-name" title="${file.path}">${file.name}</span>
                        <span class="file-size">${formatSize(file.size)}</span>
                        <span class="file-tag ${file.typeClass}">${file.typeLabel}</span>
                        ${validTag}
                        ${showClassifyBtn ? `<button class="classify-btn" data-index="${actualIndex}">🏷️ 标记</button>` : ''}
                    </div>
                `;
            }).join('');

            if (showClassifyBtn) {
                container.querySelectorAll('.classify-btn').forEach(btn => {
                    btn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        const index = parseInt(btn.dataset.index);
                        if (!isNaN(index) && this.files[index]) {
                            this.openClassifyModal(this.files[index]);
                        }
                    });
                });
            }
        }

        showFileInfo(file, files) {
            this.el.infoFilename.textContent = file.name;
            this.el.infoTotal.textContent = files.length;
            
            const validCount = files.filter(f => f.isValidExtension).length;
            const invalidCount = files.length - validCount;
            this.el.infoValid.textContent = validCount;
            this.el.infoInvalid.textContent = invalidCount;
            
            this.el.previewBtn.style.display = 'inline-block';
            
            const extractBtn = document.createElement('button');
            extractBtn.className = 'btn-extract';
            extractBtn.textContent = '📁 选择解压目录';
            extractBtn.style.cssText = 'background: #22c55e; color: white; border: none; padding: 6px 16px; border-radius: 6px; cursor: pointer; font-size: 13px;';
            extractBtn.addEventListener('click', () => {
                this.selectExtractDirectory();
            });
            
            const oldBtn = this.el.fileInfo.querySelector('.btn-extract');
            if (oldBtn) oldBtn.remove();
            this.el.fileInfo.appendChild(extractBtn);
        }

        updateFileInfo() {
            const files = this.files;
            const validCount = files.filter(f => f.isValidExtension).length;
            const invalidCount = files.length - validCount;
            this.el.infoTotal.textContent = files.length;
            this.el.infoValid.textContent = validCount;
            this.el.infoInvalid.textContent = invalidCount;
        }

        showLoading(show) {
            this.el.loading.style.display = show ? 'block' : 'none';
            this.el.uploadArea.style.opacity = show ? '0.5' : '1';
            this.el.uploadArea.style.pointerEvents = show ? 'none' : 'auto';
        }

        hideResults() {
            this.el.stats.style.display = 'none';
            this.el.filesContainer.style.display = 'none';
            this.el.searchBox.style.display = 'none';
            this.el.fileInfo.style.display = 'none';
            this.el.previewSection.style.display = 'none';
        }

        showResults() {
            this.el.stats.style.display = 'grid';
            this.el.filesContainer.style.display = 'grid';
            this.el.searchBox.style.display = 'block';
            this.el.fileInfo.style.display = 'flex';
        }

        reset() {
            this.files = [];
            this.filteredFiles = [];
            this.currentSearch = '';
            this.isExtracted = false;
            this.extractDirHandle = null;
            this.uploadedFileData = null;
            this.el.searchInput.value = '';
            this.hideResults();

            ['flashdriverList', 'appList', 'calList', 'otherList', 'invalidList'].forEach(id => {
                this.el[id].innerHTML = '<div class="file-empty">暂无文件</div>';
            });

            ['flashdriverCount', 'appCount', 'calCount', 'otherCount', 'invalidCount'].forEach(id => {
                this.el[id].textContent = '0';
            });
            ['flashdriverBadge', 'appBadge', 'calBadge', 'otherBadge', 'invalidBadge'].forEach(id => {
                this.el[id].textContent = '0';
            });

            this.el.uploadArea.style.opacity = '1';
            this.el.uploadArea.style.pointerEvents = 'auto';
            this.el.previewBtn.style.display = 'none';
            this.el.previewSection.style.display = 'none';
            
            const oldBtn = this.el.fileInfo.querySelector('.btn-extract');
            if (oldBtn) oldBtn.remove();

            addDebug('🔄 已重置');
        }
    }

    // ================================================================
    //  启动
    // ================================================================

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            window.app = new FileBrowser();
        });
    } else {
        window.app = new FileBrowser();
    }

})();