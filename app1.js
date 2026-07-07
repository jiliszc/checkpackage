/**
 * 压缩包文件编辑器 - 完整逻辑
 * 修复：统一后缀名为小写 .s19 和 .hex
 */

(function() {
    'use strict';

    console.log('🚀 应用启动中...');

    // ================================================================
    //  配置
    // ================================================================

    const CONFIG = {
        // 允许的文件后缀（统一小写）
        validExtensions: ['.s19', '.hex'],
        fileTypes: {
            flashdriver: {
                patterns: [/flash[-_]?driver/i, /fd_/i, /_fd\./i, /bootloader/i, /bl_/i, /_flash_driver_/i],
                label: 'Flash Driver',
                icon: '🚀',
                cssClass: 'flashdriver',
                renameTag: '_flash_driver_'
            },
            app: {
                patterns: [/app/i, /application/i, /firmware/i, /fw_/i, /_fw\./i, /_app_/i],
                label: 'Application',
                icon: '📱',
                cssClass: 'app',
                renameTag: '_app_'
            },
            cal: {
                patterns: [/cal/i, /calibration/i, /cal_/i, /_cal\./i, /caldata/i, /_cal_/i],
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

    /**
     * 检查文件后缀是否有效（不区分大小写）
     * 统一转为小写比较
     */
    function isValidFileExtension(filename) {
        const ext = filename.toLowerCase();
        return CONFIG.validExtensions.some(valid => ext.endsWith(valid));
    }

    /**
     * 获取文件后缀（小写）
     */
    function getFileExtension(filename) {
        const lastDot = filename.lastIndexOf('.');
        if (lastDot === -1) return '';
        return filename.substring(lastDot).toLowerCase();
    }

    /**
     * 获取文件名（不含后缀）
     */
    function getFileNameWithoutExt(filename) {
        const lastDot = filename.lastIndexOf('.');
        if (lastDot === -1) return filename;
        return filename.substring(0, lastDot);
    }

    /**
     * 修复文件名后缀为小写
     */
    function normalizeFileExtension(filename) {
        const ext = getFileExtension(filename);
        if (ext && CONFIG.validExtensions.includes(ext)) {
            // 后缀已经是小写，直接返回
            return filename;
        }
        // 检查是否是大写后缀
        const upperExt = ext.toUpperCase();
        if (CONFIG.validExtensions.some(v => v.toUpperCase() === upperExt)) {
            // 将后缀转为小写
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

    /**
     * 生成新的文件名（添加类型标识，确保后缀小写）
     */
    function generateNewFilename(filename, typeKey) {
        if (typeKey === 'other') {
            // 即使分类为 other，也要确保后缀小写
            return normalizeFileExtension(filename);
        }
        
        const typeConfig = CONFIG.fileTypes[typeKey];
        if (!typeConfig) return normalizeFileExtension(filename);
        
        const tag = typeConfig.renameTag;
        if (!tag) return normalizeFileExtension(filename);
        
        // 获取文件名（不含后缀）和后缀（小写）
        const nameWithoutExt = getFileNameWithoutExt(filename);
        const ext = getFileExtension(filename);
        
        // 如果文件名已经包含该标识，只需确保后缀小写
        if (nameWithoutExt.includes(tag)) {
            return nameWithoutExt + ext;
        }
        
        // 移除可能已有的其他类型标识
        let cleanName = nameWithoutExt;
        for (const [key, config] of Object.entries(CONFIG.fileTypes)) {
            if (key !== typeKey && config.renameTag) {
                cleanName = cleanName.replace(config.renameTag, '');
            }
        }
        
        // 添加新的标识，并确保后缀小写
        return cleanName + tag + ext;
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
            // 检查零块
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

            // 解析文件名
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

            // 解析文件大小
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
                
                // 修复：统一将后缀转为小写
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
    //  Tar 打包器
    // ================================================================

    function createTarBuffer(files) {
        addDebug('📦 开始打包 tar...');
        
        const blockSize = 512;
        const headerSize = 512;
        let totalSize = 0;
        
        const entries = files.map(file => {
            const size = file.data.length;
            totalSize += headerSize + Math.ceil(size / blockSize) * blockSize;
            return { ...file, size };
        });
        totalSize += 1024; // 末尾两个零块

        const buffer = new Uint8Array(totalSize);
        let offset = 0;
        const encoder = new TextEncoder();

        entries.forEach(file => {
            // 文件头
            const header = new Uint8Array(512);
            
            // 文件名（确保使用规范化后的名称）
            const fileName = file.name || file.path || 'unnamed';
            const nameBytes = encoder.encode(fileName);
            header.set(nameBytes.subarray(0, 100), 0);

            // 文件模式
            const mode = '0000644';
            for (let i = 0; i < mode.length && i < 8; i++) {
                header[100 + i] = mode.charCodeAt(i);
            }

            // 用户ID
            const uid = '0000000';
            for (let i = 0; i < uid.length && i < 8; i++) {
                header[108 + i] = uid.charCodeAt(i);
            }

            // 组ID
            const gid = '0000000';
            for (let i = 0; i < gid.length && i < 8; i++) {
                header[116 + i] = gid.charCodeAt(i);
            }

            // 文件大小 (八进制)
            const sizeStr = file.size.toString(8).padStart(11, '0');
            for (let i = 0; i < 11 && i < sizeStr.length; i++) {
                header[124 + i] = sizeStr.charCodeAt(i);
            }
            header[135] = 0;

            // 修改时间
            const mtime = '00000000000';
            for (let i = 0; i < 11 && i < mtime.length; i++) {
                header[136 + i] = mtime.charCodeAt(i);
            }

            // 校验和
            let checksum = 0;
            for (let i = 0; i < 512; i++) {
                checksum += header[i];
            }
            const checksumStr = checksum.toString(8).padStart(6, '0');
            for (let i = 0; i < 6 && i < checksumStr.length; i++) {
                header[148 + i] = checksumStr.charCodeAt(i);
            }
            header[154] = 0;
            header[155] = 0;

            // 类型标志 (普通文件)
            header[156] = 48; // '0'

            // 写入头部
            buffer.set(header, offset);
            offset += headerSize;

            // 写入数据
            buffer.set(file.data, offset);
            offset += Math.ceil(file.size / blockSize) * blockSize;
        });

        // 末尾两个零块
        const zeroBlock = new Uint8Array(1024);
        buffer.set(zeroBlock, offset);

        addDebug(`✅ 打包完成，大小: ${formatSize(totalSize)}`);
        return buffer;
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

            this.el = {};
            this.cacheElements();
            this.bindEvents();

            addDebug('✅ 文件浏览器已启动，等待上传...');
            addDebug('📌 有效后缀: .s19, .hex (统一小写)');
        }

        cacheElements() {
            const ids = [
                'uploadArea', 'fileInput', 'uploadBtn', 'loading', 'loadingText',
                'stats', 'filesContainer', 'searchBox', 'searchInput',
                'fileInfo', 'infoFilename', 'infoTotal', 'infoValid', 'infoInvalid',
                'downloadBtn', 'resetBtn',
                'flashdriverCount', 'appCount', 'calCount', 'otherCount', 'invalidCount',
                'flashdriverBadge', 'appBadge', 'calBadge', 'otherBadge', 'invalidBadge',
                'flashdriverList', 'appList', 'calList', 'otherList', 'invalidList',
                'classifyModal', 'modalFileName', 'modalFileExt', 'modalClose',
                'debugContent'
            ];

            ids.forEach(id => {
                this.el[id] = document.getElementById(id);
            });

            this.el.typeOptions = document.querySelectorAll('.type-option');
        }

        bindEvents() {
            const { uploadArea, fileInput, searchInput, resetBtn, downloadBtn, modalClose } = this.el;

            // 上传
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

            // 拖拽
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

            // 搜索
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

            downloadBtn.addEventListener('click', () => {
                this.downloadPackage();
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
        //  核心方法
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

            try {
                addDebug('📖 读取文件...');
                const arrayBuffer = await file.arrayBuffer();
                addDebug('📊 文件读取完成，大小: ' + arrayBuffer.byteLength);

                const files = await extractTarGz(arrayBuffer);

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

                addDebug(`✅ 完成！共 ${files.length} 个文件`);

            } catch (error) {
                addDebug('❌ 错误: ' + error.message);
                console.error(error);
                alert('❌ 解压失败: ' + error.message);
            } finally {
                this.showLoading(false);
                this.isProcessing = false;
            }
        }

        // ============================================================
        //  手动分类
        // ============================================================

        openClassifyModal(file) {
            this.pendingClassify = file;
            this.el.modalFileName.textContent = '📄 ' + file.name;
            const ext = getFileExtension(file.name);
            this.el.modalFileExt.textContent = '扩展名: ' + (ext || '无') + ' (必须为 .s19 或 .hex)';
            this.el.classifyModal.classList.add('show');
        }

        closeModal() {
            this.el.classifyModal.classList.remove('show');
            this.pendingClassify = null;
        }

        classifyFile(type) {
            if (!this.pendingClassify) {
                addDebug('⚠️ 没有待分类的文件');
                return;
            }

            const file = this.pendingClassify;
            addDebug(`🏷️ 分类文件: ${file.name} → ${type}`);

            // 更新类型
            file.type = type;
            const typeConfig = CONFIG.fileTypes[type] || CONFIG.otherType;
            file.typeLabel = typeConfig.label;
            file.typeIcon = typeConfig.icon;
            file.typeClass = typeConfig.cssClass;
            file.isManuallyClassified = true;
            file.needsClassification = false;

            // 生成新文件名（自动处理后缀大小写）
            const newName = generateNewFilename(file.originalName, type);
            if (newName !== file.name) {
                file.name = newName;
                addDebug(`🔄 重命名: ${file.originalName} → ${newName}`);
                
                // 重新检查后缀是否有效
                file.isValidExtension = isValidFileExtension(newName);
            }

            this.closeModal();
            this.renderStats(this.files);
            this.renderFiles();
            this.updateFileInfo();
        }

        // ============================================================
        //  下载打包
        // ============================================================

        downloadPackage() {
            addDebug('📥 开始打包下载...');

            // 检查是否有无效后缀的文件
            const invalidFiles = this.files.filter(f => !f.isValidExtension);
            if (invalidFiles.length > 0) {
                addDebug(`⚠️ 有 ${invalidFiles.length} 个无效后缀的文件将被保留`);
            }

            // 打包所有文件
            const filesToPack = this.files.map(f => ({
                name: f.name,
                path: f.path || f.name,
                data: f.data,
                size: f.data.length
            }));

            try {
                const tarBuffer = createTarBuffer(filesToPack);
                const gzipData = pako.gzip(tarBuffer);
                
                const filename = this.originalFilename + '_classified.tar.gz';
                const blob = new Blob([gzipData], { type: 'application/gzip' });
                
                // 使用 FileSaver 或手动下载
                if (typeof saveAs !== 'undefined') {
                    saveAs(blob, filename);
                } else {
                    const link = document.createElement('a');
                    link.href = URL.createObjectURL(blob);
                    link.download = filename;
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
                }
                
                addDebug(`✅ 下载完成: ${filename}`);
            } catch (error) {
                addDebug('❌ 打包失败: ' + error.message);
                alert('打包失败: ' + error.message);
            }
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
            
            this.el.downloadBtn.style.display = 'inline-block';
        }

        updateFileInfo() {
            const files = this.files;
            const validCount = files.filter(f => f.isValidExtension).length;
            const invalidCount = files.length - validCount;
            this.el.infoTotal.textContent = files.length;
            this.el.infoValid.textContent = validCount;
            this.el.infoInvalid.textContent = invalidCount;
        }

        // ============================================================
        //  UI 控制
        // ============================================================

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
            this.el.downloadBtn.style.display = 'none';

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