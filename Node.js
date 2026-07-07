// server.js
const express = require('express');
const multer = require('multer');
const tar = require('tar');
const fs = require('fs');
const path = require('path');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// 配置文件上传
const storage = multer.diskStorage({
    destination: './uploads/',
    filename: (req, file, cb) => {
        cb(null, file.originalname);
    }
});
const upload = multer({ storage });

// 文件类型分类规则
const FILE_TYPES = {
    flashdriver: {
        keywords: ['flashdriver', 'flash_driver', 'flash-driver'],
        label: 'Flash Driver',
        color: '#4CAF50'
    },
    app: {
        keywords: ['app', 'application', 'firmware'],
        label: 'Application',
        color: '#2196F3'
    },
    cal: {
        keywords: ['cal', 'calibration', 'cal_data', 'cal-data'],
        label: 'Calibration',
        color: '#FF9800'
    }
};

// 检测文件类型
function detectFileType(filename) {
    const lowerName = filename.toLowerCase();
    
    for (const [type, config] of Object.entries(FILE_TYPES)) {
        if (config.keywords.some(keyword => lowerName.includes(keyword))) {
            return type;
        }
    }
    return 'other';
}

// 解压并获取文件列表
async function extractAndList(tarPath) {
    const extractDir = path.join('./extracted', path.basename(tarPath, '.tar.gz'));
    
    // 创建解压目录
    if (!fs.existsSync(extractDir)) {
        fs.mkdirSync(extractDir, { recursive: true });
    }

    // 解压文件
    await tar.x({
        file: tarPath,
        cwd: extractDir,
        gzip: true
    });

    // 遍历获取文件列表
    const files = [];
    const walkDir = (dir, basePath = '') => {
        const items = fs.readdirSync(dir);
        for (const item of items) {
            const fullPath = path.join(dir, item);
            const relativePath = path.join(basePath, item);
            const stat = fs.statSync(fullPath);
            
            if (stat.isDirectory()) {
                walkDir(fullPath, relativePath);
            } else {
                const type = detectFileType(item);
                files.push({
                    name: item,
                    path: relativePath,
                    fullPath: fullPath,
                    size: stat.size,
                    modified: stat.mtime,
                    type: type,
                    typeLabel: FILE_TYPES[type]?.label || 'Uncategorized',
                    icon: getFileIcon(item)
                });
            }
        }
    };

    walkDir(extractDir);
    return files;
}

// 获取文件图标
function getFileIcon(filename) {
    const ext = path.extname(filename).toLowerCase();
    const icons = {
        '.s19': '📦',
        '.hex': '🔢',
        '.bin': '💾',
        '.elf': '⚙️',
        '.map': '🗺️',
        '.txt': '📄',
        '.cfg': '⚙️',
        '.xml': '📋',
        '.json': '📊',
        '.c': '📝',
        '.h': '📎'
    };
    return icons[ext] || '📄';
}

// API: 上传并解压
app.post('/api/upload', upload.single('file'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded' });
        }

        const filePath = req.file.path;
        const files = await extractAndList(filePath);
        
        // 按类型分组统计
        const stats = {};
        files.forEach(f => {
            stats[f.type] = (stats[f.type] || 0) + 1;
        });

        res.json({
            success: true,
            filename: req.file.originalname,
            totalFiles: files.length,
            stats: stats,
            files: files
        });
    } catch (error) {
        console.error('Error processing file:', error);
        res.status(500).json({ error: error.message });
    }
});

// API: 获取文件内容预览
app.get('/api/preview/:type', (req, res) => {
    const { type } = req.params;
    const filePath = req.query.path;
    
    if (!filePath) {
        return res.status(400).json({ error: 'No file path provided' });
    }

    try {
        const content = fs.readFileSync(filePath, 'utf-8');
        const lines = content.split('\n').slice(0, 100); // 只返回前100行
        res.json({
            success: true,
            content: lines.join('\n'),
            lineCount: content.split('\n').length
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

const PORT = 3000;
app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});