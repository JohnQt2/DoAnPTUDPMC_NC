/**
 * Vocabulary Thematic Clustering Engine (HSK 1–6)
 * Phân nhóm từ vựng thành các cụm chủ đề nhỏ, trực quan và dễ ghi nhớ theo ngữ nghĩa
 * cho cả Kho từ vựng (#/vocab) và chặng Từ vựng trong bài học (LessonPage).
 */

export type VocabTopicId =
  | 'greetings-people'
  | 'time-numbers'
  | 'food-shopping'
  | 'study-work'
  | 'travel-places'
  | 'health-daily'
  | 'nature-society'
  | 'feelings-traits'
  | 'actions-core'
  | 'grammar-connectors';

export interface VocabTopicMeta {
  id: VocabTopicId;
  title: string;
  shortTitle: string;
  subtitle: string;
  glyph: string;
  accentBg: string;
  accentText: string;
  accentBorder: string;
  order: number;
}

export interface ClassifiableVocab {
  word: string;
  meaning: string;
  wordType?: string | null;
  pinyin?: string;
}

export interface VocabTopicCluster<T> {
  id: string;
  topicId: VocabTopicId | 'unit';
  title: string;
  shortTitle: string;
  subtitle: string;
  glyph: string;
  accentBg: string;
  accentText: string;
  accentBorder: string;
  items: T[];
  unitOrder?: number | null;
}

export const VOCAB_TOPICS: Record<VocabTopicId, VocabTopicMeta> = {
  'greetings-people': {
    id: 'greetings-people',
    title: 'Giao tiếp & Con người',
    shortTitle: 'Con người',
    subtitle: 'Chào hỏi, xưng hô, gia đình, bạn bè và quan hệ xã giao',
    glyph: '人',
    accentBg: 'bg-rose-500/10',
    accentText: 'text-[#C41E3A]',
    accentBorder: 'border-rose-200/80',
    order: 1,
  },
  'time-numbers': {
    id: 'time-numbers',
    title: 'Thời gian & Số đếm',
    shortTitle: 'Thời gian',
    subtitle: 'Ngày tháng, giờ giấc, số lượng và lượng từ thông dụng',
    glyph: '时',
    accentBg: 'bg-amber-500/12',
    accentText: 'text-amber-700',
    accentBorder: 'border-amber-200/80',
    order: 2,
  },
  'food-shopping': {
    id: 'food-shopping',
    title: 'Ẩm thực & Mua sắm',
    shortTitle: 'Ẩm thực',
    subtitle: 'Đồ ăn, thức uống, giá cả, mua bán và hàng hóa hằng ngày',
    glyph: '食',
    accentBg: 'bg-orange-500/12',
    accentText: 'text-orange-700',
    accentBorder: 'border-orange-200/80',
    order: 3,
  },
  'study-work': {
    id: 'study-work',
    title: 'Học tập & Công việc',
    shortTitle: 'Học & Làm',
    subtitle: 'Trường lớp, ngôn ngữ, nghề nghiệp, công ty và kinh doanh',
    glyph: '学',
    accentBg: 'bg-sky-500/12',
    accentText: 'text-sky-700',
    accentBorder: 'border-sky-200/80',
    order: 4,
  },
  'travel-places': {
    id: 'travel-places',
    title: 'Địa điểm & Di chuyển',
    shortTitle: 'Đi lại',
    subtitle: 'Phương hướng, vị trí, giao thông, du lịch và địa danh',
    glyph: '行',
    accentBg: 'bg-teal-500/12',
    accentText: 'text-teal-700',
    accentBorder: 'border-teal-200/80',
    order: 5,
  },
  'health-daily': {
    id: 'health-daily',
    title: 'Đời sống & Sức khỏe',
    shortTitle: 'Đời sống',
    subtitle: 'Nhà cửa, đồ dùng, cơ thể, sức khỏe, thể thao và sinh hoạt',
    glyph: '生',
    accentBg: 'bg-emerald-500/12',
    accentText: 'text-emerald-700',
    accentBorder: 'border-emerald-200/80',
    order: 6,
  },
  'nature-society': {
    id: 'nature-society',
    title: 'Thiên nhiên & Xã hội',
    shortTitle: 'Xã hội',
    subtitle: 'Thời tiết, môi trường, văn hóa, nghệ thuật, công nghệ và xã hội',
    glyph: '世',
    accentBg: 'bg-indigo-500/10',
    accentText: 'text-indigo-700',
    accentBorder: 'border-indigo-200/80',
    order: 7,
  },
  'feelings-traits': {
    id: 'feelings-traits',
    title: 'Cảm xúc & Mô tả',
    shortTitle: 'Mô tả',
    subtitle: 'Tính chất, trạng thái, màu sắc, cảm xúc và đánh giá',
    glyph: '情',
    accentBg: 'bg-fuchsia-500/10',
    accentText: 'text-fuchsia-700',
    accentBorder: 'border-fuchsia-200/80',
    order: 8,
  },
  'actions-core': {
    id: 'actions-core',
    title: 'Hành động thông dụng',
    shortTitle: 'Hành động',
    subtitle: 'Các động từ cốt lõi diễn tả hành vi, suy nghĩ và tương tác',
    glyph: '动',
    accentBg: 'bg-violet-500/10',
    accentText: 'text-violet-700',
    accentBorder: 'border-violet-200/80',
    order: 9,
  },
  'grammar-connectors': {
    id: 'grammar-connectors',
    title: 'Từ nối, Phó từ & Thành ngữ',
    shortTitle: 'Từ nối',
    subtitle: 'Phó từ, liên từ, giới từ, trợ từ và thành ngữ biểu đạt sắc thái',
    glyph: '文',
    accentBg: 'bg-stone-500/12',
    accentText: 'text-stone-700',
    accentBorder: 'border-stone-300/80',
    order: 10,
  },
};

/**
 * Tạo biểu thức chính quy khớp từ/cụm từ tiếng Việt chuẩn Unicode (không cắt nhầm dấu tiếng Việt).
 */
function buildViPhraseRegex(phrases: string[]): RegExp {
  const escaped = phrases.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${escaped.join('|')})(?![\\p{L}\\p{N}])`, 'iu');
}

const GEO_PROPER_NOUN_RE = buildViPhraseRegex([
  'trung quốc', 'bắc kinh', 'thượng hải', 'quảng châu', 'tế nam', 'hà nội', 'việt nam',
  'mỹ', 'anh', 'pháp', 'đức', 'nhật bản', 'hàn quốc', 'thái lan', 'singapore', 'nga', 'úc',
  'châu á', 'châu âu', 'trường thành', 'hoàng hà', 'trường giang', 'thành phố', 'tỉnh', 'địa danh',
]);

const TOPIC_RULES: Array<{
  id: VocabTopicId;
  zhRe?: RegExp;
  viRe: RegExp;
}> = [
  {
    id: 'study-work',
    zhRe: /(老师|学生|学校|大学|中学|小学|教室|课堂|汉语|中文|英语|语文|作业|考试|成绩|毕业|专业|学习|复习|预习|词典|书包|图书馆|工作|职业|公司|经理|秘书|老板|员工|同事|办公室|会议|报告|计划|项目|面试|招聘|工资|薪水|加班|企业|商业|贸易|银行|合同|律师|记者|导演|作家|教授|科研|电脑|手机)/,
    viRe: buildViPhraseRegex([
      'giáo viên', 'thầy giáo', 'cô giáo', 'học sinh', 'sinh viên', 'trường học', 'đại học', 'lớp học',
      'bài học', 'sách', 'vở', 'từ vựng', 'chữ hán', 'ngữ pháp', 'tiếng trung', 'tiếng hán', 'tiếng anh',
      'ngoại ngữ', 'thi cử', 'kỳ thi', 'đề thi', 'điểm số', 'bài tập', 'tốt nghiệp', 'chuyên ngành',
      'kiến thức', 'giáo dục', 'nghiên cứu', 'học tập', 'ôn tập', 'từ điển', 'thư viện',
      'công việc', 'làm việc', 'nghề nghiệp', 'công ty', 'doanh nghiệp', 'giám đốc', 'nhân viên',
      'thư ký', 'văn phòng', 'cuộc họp', 'báo cáo', 'kế hoạch', 'dự án', 'phỏng vấn', 'tuyển dụng',
      'tiền lương', 'tăng ca', 'kinh doanh', 'thương mại', 'ngân hàng', 'hợp đồng', 'nhiệm vụ',
      'sự nghiệp', 'kinh nghiệm', 'kỹ năng', 'tài liệu', 'máy tính', 'hiệu suất', 'lãnh đạo', 'chức vụ',
    ]),
  },
  {
    id: 'greetings-people',
    zhRe: /^(你好|您好|谢谢|不客气|再见|对不起|没关系|请问|请|喂|爸爸|妈妈|哥哥|姐姐|弟弟|妹妹|儿子|女儿|爷爷|奶奶|姥姥|外公|外婆|丈夫|妻子|老公|老婆|太太|先生|小姐|女士|朋友|同学|邻居|客人|主人|家人|家庭|孩子|小孩|男人|女人|大家|大伙儿|自己|别人|人家|我|你|您|他|她|它|我们|你们|他们|她们|谁|名字|姓)$/,
    viRe: buildViPhraseRegex([
      'xin chào', 'chào hỏi', 'cảm ơn', 'xin lỗi', 'tạm biệt', 'không sao', 'khách sáo', 'a lô',
      'bố', 'ba', 'cha', 'mẹ', 'má', 'anh trai', 'chị gái', 'em trai', 'em gái', 'con trai', 'con gái',
      'ông nội', 'bà nội', 'ông ngoại', 'bà ngoại', 'gia đình', 'người thân', 'bố mẹ', 'cha mẹ',
      'vợ', 'chồng', 'kết hôn', 'ly hôn', 'người yêu', 'bạn trai', 'bạn gái', 'bạn bè', 'bạn học',
      'đồng nghiệp', 'hàng xóm', 'khách mời', 'vị khách', 'tiểu thư', 'quý ông', 'phụ nữ', 'đàn ông',
      'trẻ em', 'em bé', 'con người', 'nhân vật', 'họ tên', 'tên gọi', 'chúng tôi', 'chúng ta',
      'các bạn', 'bản thân', 'người khác', 'ông chủ', 'khách hàng', 'cư dân', 'thanh niên', 'người già',
    ]),
  },
  {
    id: 'time-numbers',
    zhRe: /(^[零一二两三四五六七八九十百千万亿半几多少第岁号]$|今天|明天|昨天|去年|今年|明年|星期|周末|上午|中午|下午|晚上|早上|傍晚|现在|时候|时间|分钟|小时|一刻|刚才|以前|以后|将来|未来|永远|曾经|瞬间|刹那|片刻|季节|春天|夏天|秋天|冬天|世纪|年代|日程)/,
    viRe: buildViPhraseRegex([
      'giờ', 'phút', 'giây', 'ngày', 'tháng', 'năm', 'tuần', 'cuối tuần',
      'thứ hai', 'thứ ba', 'thứ tư', 'thứ năm', 'thứ sáu', 'thứ bảy', 'chủ nhật',
      'hôm nay', 'ngày mai', 'hôm qua', 'năm nay', 'năm ngoái', 'sang năm',
      'buổi sáng', 'buổi trưa', 'buổi chiều', 'buổi tối', 'ban đêm', 'bây giờ', 'hiện tại',
      'tương lai', 'quá khứ', 'thời gian', 'mùa xuân', 'mùa hạ', 'mùa hè', 'mùa thu', 'mùa đông',
      'tuổi', 'số đếm', 'số lượng', 'phần trăm', 'lượng từ', 'hàng năm', 'hàng ngày',
      'kỳ hạn', 'đúng giờ', 'muộn', 'sớm', 'thế kỷ', 'khoảnh khắc', 'chốc lát', 'vừa mới',
    ]),
  },
  {
    id: 'food-shopping',
    zhRe: /(吃饭|做饭|米饭|面包|面条|饺子|包子|鸡蛋|牛奶|咖啡|水果|苹果|西瓜|香蕉|葡萄|饮料|果汁|啤酒|白酒|菜单|餐厅|饭馆|超市|商店|市场|衣服|裤子|裙子|鞋子|帽子|眼镜|手表|钱包|礼物|打折|便宜|发票|现金|刷卡|味道|好吃|好喝|佳肴|蛋糕|奶茶|火锅)/,
    viRe: buildViPhraseRegex([
      'ăn cơm', 'ăn uống', 'uống nước', 'món ăn', 'thức ăn', 'đồ ăn', 'thức uống', 'đồ uống',
      'trà', 'cà phê', 'sữa', 'rượu', 'bia', 'nước ép', 'trái cây', 'hoa quả', 'táo', 'dưa hấu', 'chuối',
      'bánh mì', 'bánh ngọt', 'bánh bao', 'sủi cảo', 'trứng', 'mì sợi', 'thịt', 'cá', 'canh', 'súp',
      'đường', 'muối', 'ngọt', 'chua', 'cay', 'đắng', 'mặn', 'đói', 'khát', 'no bụng',
      'nhà hàng', 'quán ăn', 'bữa sáng', 'bữa trưa', 'bữa tối', 'nấu ăn',
      'mua sắm', 'mua bán', 'giá cả', 'tiền bạc', 'nhân dân tệ', 'đắt', 'rẻ', 'giảm giá',
      'cửa hàng', 'siêu thị', 'chợ', 'quần áo', 'cái áo', 'cái quần', 'váy', 'giày', 'mũ',
      'túi xách', 'quà tặng', 'hóa đơn', 'hàng hóa', 'sản phẩm', 'tiêu dùng', 'hương vị', 'ngon', 'mỹ vị',
    ]),
  },
  {
    id: 'travel-places',
    zhRe: /(旅游|旅行|风景|地图|护照|行李|飞机|机场|火车|地铁|出租车|公共汽车|自行车|船|车票|机票|宾馆|酒店|城市|农村|乡镇|国家|首都|北方|南方|东方|西方|前面|后面|左边|右边|上面|下面|里面|外面|中间|旁边|附近|这儿|那儿|哪儿|街道|马路|桥梁|车站)/,
    viRe: buildViPhraseRegex([
      'du lịch', 'đi du lịch', 'phương tiện', 'ô tô', 'xe hơi', 'xe buýt', 'xe đạp', 'taxi',
      'tàu hỏa', 'tàu điện', 'máy bay', 'sân bay', 'nhà ga', 'bến xe', 'vé máy bay', 'vé tàu',
      'hộ chiếu', 'hành lý', 'khách sạn', 'nhà nghỉ', 'bản đồ', 'con đường', 'đường phố', 'ngã tư',
      'thành phố', 'thủ đô', 'nông thôn', 'quốc gia', 'đất nước', 'địa điểm', 'vị trí', 'phương hướng',
      'phía trước', 'phía sau', 'bên trái', 'bên phải', 'bên trên', 'bên dưới', 'bên trong', 'bên ngoài',
      'ở giữa', 'bên cạnh', 'gần đây', 'phía đông', 'phía tây', 'phía nam', 'phía bắc',
      'ở đây', 'ở kia', 'ở đâu', 'khởi hành', 'phong cảnh', 'danh lam', 'cư trú', 'địa chỉ',
    ]),
  },
  {
    id: 'health-daily',
    zhRe: /(身体|健康|医院|医生|护士|感冒|发烧|咳嗽|头疼|吃药|打针|休息|睡觉|起床|洗澡|刷牙|打扫|干净|房间|客厅|卧室|厨房|洗手间|桌子|椅子|沙发|电视|冰箱|空调|洗衣机|电梯|杯子|伞|运动|锻炼|跑步|游泳|足球|篮球|羽毛球|眼睛|耳朵|鼻子|嘴巴|头发|腿|脚|肚子|心跳)/,
    viRe: buildViPhraseRegex([
      'cơ thể', 'sức khỏe', 'khỏe mạnh', 'đầu óc', 'đôi mắt', 'mắt', 'lỗ tai', 'mũi', 'miệng',
      'bàn tay', 'đôi chân', 'bàn chân', 'cẳng chân', 'trái tim', 'bụng',
      'bệnh', 'bị ốm', 'đau ốm', 'đau nhức', 'sốt', 'cảm cúm', 'ho', 'uống thuốc', 'bệnh viện', 'bác sĩ',
      'y tá', 'khám bệnh', 'nghỉ ngơi', 'đi ngủ', 'ngủ', 'thức dậy', 'tắm rửa', 'đánh răng',
      'ngôi nhà', 'căn phòng', 'phòng khách', 'phòng ngủ', 'nhà bếp', 'cửa sổ', 'cái bàn', 'cái ghế',
      'ghế sô-pha', 'cái giường', 'cái cốc', 'cái ly', 'ti vi', 'tủ lạnh', 'điều hòa', 'máy giặt',
      'thang máy', 'cái ô', 'dọn dẹp', 'sạch sẽ', 'thể thao', 'vận động', 'bóng đá', 'bóng rổ',
      'bơi lội', 'chạy bộ', 'tập thể dục', 'sinh hoạt', 'thói quen', 'cuộc sống', 'đời sống',
    ]),
  },
  {
    id: 'nature-society',
    zhRe: /(天气|晴天|阴天|下雨|下雪|刮风|太阳|月亮|星星|天空|森林|大树|花草|动物|熊猫|小猫|小狗|小鸟|自然|环境|污染|保护|社会|文化|历史|传统|习俗|节日|艺术|音乐|歌曲|跳舞|绘画|电影|小说|故事|网络|科技|科学|法律|政治|经济|新闻|媒体|世界|地球|宇宙|空气|资源)/,
    viRe: buildViPhraseRegex([
      'thời tiết', 'trời nắng', 'trời mưa', 'mưa', 'tuyết', 'cơn gió', 'đám mây', 'mặt trời', 'mặt trăng',
      'bầu trời', 'ngôi sao', 'cây cối', 'cái cây', 'bông hoa', 'cỏ cây', 'khu rừng', 'biển cả', 'dòng sông',
      'ngọn núi', 'leo núi', 'thiên nhiên', 'môi trường', 'ô nhiễm', 'bảo vệ', 'sinh thái', 'tài nguyên',
      'động vật', 'con mèo', 'con chó', 'con chim', 'con ngựa', 'gấu trúc',
      'xã hội', 'văn hóa', 'lịch sử', 'truyền thống', 'phong tục', 'lễ hội', 'tết', 'nghệ thuật',
      'âm nhạc', 'bài hát', 'nhảy múa', 'hội họa', 'phim', 'điện ảnh', 'tiểu thuyết', 'câu chuyện',
      'mạng internet', 'công nghệ', 'khoa học', 'pháp luật', 'chính trị', 'kinh tế', 'tin tức',
      'báo chí', 'truyền thông', 'thế giới', 'trái đất', 'cộng đồng', 'tình yêu',
    ]),
  },
  {
    id: 'feelings-traits',
    zhRe: /(高兴|开心|快乐|幸福|满意|激动|兴奋|紧张|担心|害怕|难过|伤心|生气|后悔|遗憾|骄傲|害羞|孤单|无聊|舒服|着急|感动|羡慕|浪漫|幽默|热情|友好|认真|仔细|马虎|聪明|漂亮|重要|简单|复杂|容易|困难|安全|危险|安静|热闹|和睦|亲密|融洽|性格|脾气|心情|印象|缺点|优点)/,
    viRe: buildViPhraseRegex([
      'vui vẻ', 'hạnh phúc', 'hài lòng', 'hào hứng', 'hồi hộp', 'căng thẳng', 'lo lắng', 'sốt ruột',
      'sợ hãi', 'buồn bã', 'đau lòng', 'tức giận', 'hối hận', 'tiếc nuối', 'tự hào', 'ngại ngùng',
      'cô đơn', 'nhàm chán', 'thoải mái', 'mệt mỏi', 'cảm động', 'ngưỡng mộ', 'lãng mạn', 'hài hước',
      'nhiệt tình', 'thân thiện', 'nghiêm túc', 'cẩn thận', 'thông minh', 'xinh đẹp', 'đẹp trai',
      'quan trọng', 'đơn giản', 'phức tạp', 'dễ dàng', 'khó khăn', 'an toàn', 'nguy hiểm',
      'yên tĩnh', 'náo nhiệt', 'hòa thuận', 'thân thiết', 'cảm xúc', 'tâm trạng', 'tính cách', 'tính khí',
      'thái độ', 'ấn tượng', 'khuyết điểm', 'ưu điểm', 'màu đỏ', 'màu vàng', 'màu xanh', 'màu trắng', 'màu đen',
    ]),
  },
];

/**
 * Phân loại 1 từ vựng tiếng Trung vào đúng 1 trong 10 cụm chủ đề nhỏ.
 */
export function classifyVocabTopic(item: ClassifiableVocab): VocabTopicId {
  const word = (item.word || '').trim();
  const meaning = (item.meaning || '').trim();
  const wordType = (item.wordType || '').toLowerCase().trim();

  // 1. Danh từ riêng (tên người vs địa danh)
  if (wordType === 'dt. riêng') {
    if (GEO_PROPER_NOUN_RE.test(meaning)) return 'travel-places';
    return 'greetings-people';
  }

  // 2. Thành ngữ / liên từ / giới từ / trợ từ / phó từ / thán từ -> Từ nối, Phó từ & Thành ngữ
  const isStructuralPos =
    /(thành ngữ|liên\.|giới\.|trợ\.|phó\.|ct\.)/.test(wordType) &&
    !/(đgt\.|dt\.)/.test(wordType);

  if (isStructuralPos) {
    if (buildViPhraseRegex(['hôm nay', 'ngày mai', 'bây giờ', 'vừa mới', 'lập tức', 'mãi mãi', 'từ xưa']).test(meaning)) {
      return 'time-numbers';
    }
    return 'grammar-connectors';
  }

  // 3. Đại từ & cụm giao tiếp cơ bản
  if (wordType === 'đt.' || wordType === 'cụm.') {
    if (buildViPhraseRegex(['đây', 'kia', 'đâu', 'chỗ này', 'chỗ kia', 'chỗ nào', 'nơi này']).test(meaning)) {
      return 'travel-places';
    }
    if (buildViPhraseRegex(['bao nhiêu', 'mấy', 'lúc nào']).test(meaning)) {
      return 'time-numbers';
    }
    if (
      buildViPhraseRegex([
        'bạn', 'tôi', 'mình', 'ngài', 'anh ấy', 'cô ấy', 'chúng tôi', 'chúng ta', 'các bạn',
        'mọi người', 'người khác', 'ai', 'không sao', 'khách sáo', 'tạm biệt', 'xin lỗi', 'cảm ơn',
      ]).test(meaning)
    ) {
      return 'greetings-people';
    }
    return 'grammar-connectors';
  }

  // 4. Số từ / lượng từ
  if (/(số\.|số lượng\.|lượng\.)/.test(wordType) && !/(dt\.|đgt\.)/.test(wordType)) {
    return 'time-numbers';
  }

  // 5. Khớp chính xác theo từ Hán trọng tâm trước, sau đó theo nghĩa tiếng Việt chuẩn Unicode
  for (const rule of TOPIC_RULES) {
    if (rule.zhRe && rule.zhRe.test(word)) {
      return rule.id;
    }
  }
  for (const rule of TOPIC_RULES) {
    if (rule.viRe.test(meaning)) {
      return rule.id;
    }
  }

  // 6. Fallback sạch theo từ loại
  if (wordType.startsWith('tt.')) return 'feelings-traits';
  if (wordType.startsWith('đgt.')) return 'actions-core';
  if (/(phó\.|liên\.|giới\.|trợ\.|thành ngữ)/.test(wordType)) return 'grammar-connectors';
  if (wordType.startsWith('dt.')) return 'nature-society';
  return 'actions-core';
}

/**
 * Nhóm danh sách từ vựng thành các cụm chủ đề nhỏ (sắp xếp theo thứ tự chủ đề tự nhiên).
 */
export function groupVocabByTopic<T extends ClassifiableVocab>(
  items: T[]
): VocabTopicCluster<T>[] {
  const buckets = new Map<VocabTopicId, T[]>();

  for (const item of items) {
    const topicId = classifyVocabTopic(item);
    const list = buckets.get(topicId);
    if (list) list.push(item);
    else buckets.set(topicId, [item]);
  }

  return Array.from(buckets.entries())
    .map(([topicId, list]) => {
      const meta = VOCAB_TOPICS[topicId];
      return {
        id: topicId,
        topicId,
        title: meta.title,
        shortTitle: meta.shortTitle,
        subtitle: meta.subtitle,
        glyph: meta.glyph,
        accentBg: meta.accentBg,
        accentText: meta.accentText,
        accentBorder: meta.accentBorder,
        items: list,
      };
    })
    .sort(
      (a, b) =>
        VOCAB_TOPICS[a.topicId as VocabTopicId].order -
        VOCAB_TOPICS[b.topicId as VocabTopicId].order
    );
}

/**
 * Nhóm danh sách từ vựng theo từng Bài / Unit của giáo trình HSK.
 */
export function groupVocabByUnit<
  T extends ClassifiableVocab & {
    hskLevel?: string;
    unitId?: number | null;
    unitOrder?: number | null;
    unitTitle?: string | null;
  }
>(items: T[]): VocabTopicCluster<T>[] {
  const buckets = new Map<
    string,
    { title: string; hskLevel: string; unitOrder: number; items: T[] }
  >();

  for (const item of items) {
    const lvl = (item.hskLevel || 'HSK1').toUpperCase();
    const order = item.unitOrder ?? 999;
    const rawTitle = (item.unitTitle || '').trim();
    const cleanTitle = rawTitle || `${lvl.replace('HSK', 'HSK ')} · Bài ${order}`;
    const key = `${lvl}::${order}::${cleanTitle}`;

    const existing = buckets.get(key);
    if (existing) {
      existing.items.push(item);
    } else {
      buckets.set(key, {
        title: cleanTitle,
        hskLevel: lvl,
        unitOrder: order,
        items: [item],
      });
    }
  }

  return Array.from(buckets.entries())
    .sort(([, a], [, b]) => {
      if (a.hskLevel !== b.hskLevel) return a.hskLevel.localeCompare(b.hskLevel);
      return a.unitOrder - b.unitOrder;
    })
    .map(([key, group]) => {
      const short =
        group.title.length > 34 ? `${group.title.slice(0, 33).trim()}…` : group.title;
      return {
        id: key,
        topicId: 'unit' as const,
        title: group.title,
        shortTitle: short,
        subtitle: `${group.hskLevel.replace('HSK', 'HSK ')} · Cụm từ vựng theo bài học`,
        glyph: group.unitOrder < 999 ? String(group.unitOrder) : '课',
        accentBg: 'bg-[#C41E3A]/10',
        accentText: 'text-[#C41E3A]',
        accentBorder: 'border-[#C41E3A]/20',
        items: group.items,
        unitOrder: group.unitOrder,
      };
    });
}

/**
 * Chia danh sách từ vựng trong 1 bài học (LessonPage) thành các cụm chủ đề nhỏ cân bằng (tối đa `maxClusterSize` từ/cụm).
 */
export function buildLessonVocabClusters<T extends ClassifiableVocab>(
  items: T[],
  maxClusterSize = 8
): Array<{
  id: string;
  topicId: VocabTopicId;
  title: string;
  shortTitle: string;
  glyph: string;
  items: Array<{ item: T; globalIndex: number }>;
}> {
  if (items.length === 0) return [];

  const buckets = new Map<VocabTopicId, Array<{ item: T; globalIndex: number }>>();
  items.forEach((item, idx) => {
    const topicId = classifyVocabTopic(item);
    const list = buckets.get(topicId);
    if (list) list.push({ item, globalIndex: idx });
    else buckets.set(topicId, [{ item, globalIndex: idx }]);
  });

  const ordered = Array.from(buckets.entries()).sort(
    ([a], [b]) => VOCAB_TOPICS[a].order - VOCAB_TOPICS[b].order
  );

  const result: Array<{
    id: string;
    topicId: VocabTopicId;
    title: string;
    shortTitle: string;
    glyph: string;
    items: Array<{ item: T; globalIndex: number }>;
  }> = [];

  for (const [topicId, list] of ordered) {
    const meta = VOCAB_TOPICS[topicId];
    if (list.length <= maxClusterSize) {
      result.push({
        id: topicId,
        topicId,
        title: meta.title,
        shortTitle: meta.shortTitle,
        glyph: meta.glyph,
        items: list,
      });
    } else {
      // Chia đều để tránh cụm đuôi chỉ có 1 từ (VD: 9 từ -> 5 + 4 thay vì 8 + 1)
      const partCount = Math.ceil(list.length / maxClusterSize);
      const baseSize = Math.floor(list.length / partCount);
      const remainder = list.length % partCount;
      let cursor = 0;
      for (let p = 0; p < partCount; p++) {
        const size = baseSize + (p < remainder ? 1 : 0);
        const slice = list.slice(cursor, cursor + size);
        cursor += size;
        result.push({
          id: `${topicId}-${p + 1}`,
          topicId,
          title: `${meta.title} (${p + 1}/${partCount})`,
          shortTitle: `${meta.shortTitle} ${p + 1}`,
          glyph: meta.glyph,
          items: slice,
        });
      }
    }
  }

  return result;
}
