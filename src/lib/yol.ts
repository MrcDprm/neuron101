// Yolun bütün konuları, öğrenme sırasıyla. Levha numarası bu sıradan gelir: konunun yoldaki yeri.
// Bir konu yazıldıkça icerik klasörüne eklenir; buradaki ad ve adres sayfadaki bağlantılar için kullanılır.

export interface KonuKaydi {
  readonly slug: string;
  readonly ad: string;
  readonly slugEn: string;
  readonly adEn: string;
}

export interface Unite {
  readonly no: number;
  readonly slug: string;
  readonly slugEn: string;
  readonly ad: string;
  readonly adEn: string;
  readonly konular: readonly KonuKaydi[];
}

const k = (slug: string, ad: string, slugEn: string, adEn: string): KonuKaydi => ({ slug, ad, slugEn, adEn });

export const UNITELER: readonly Unite[] = [
  {
    no: 1, slug: 'matematik', slugEn: 'math', ad: 'Matematik temelleri', adEn: 'Math foundations',
    konular: [
      k('vektor', 'Vektör', 'vector', 'Vector'), k('vektor-toplama', 'Vektör toplama ve ölçekleme', 'vector-addition', 'Vector addition and scaling'), k('nokta-carpim', 'Nokta çarpım', 'dot-product', 'Dot product'),
      k('matris-carpimi', 'Matris çarpımı', 'matrix-multiplication', 'Matrix multiplication'), k('matris-donusumu', 'Matris dönüşümü', 'matrix-transformation', 'Matrix transformation'), k('ozdeger', 'Özdeğer ve özvektör', 'eigenvalues', 'Eigenvalues and eigenvectors'),
      k('turev', 'Türev', 'derivative', 'Derivative'), k('zincir-kurali', 'Zincir kuralı', 'chain-rule', 'Chain rule'), k('gradyan', 'Kısmi türev ve gradyan', 'gradient', 'Partial derivatives and the gradient'),
      k('olasilik', 'Olasılık ve Bayes', 'probability', 'Probability and Bayes'), k('dagilimlar', 'Dağılımlar ve entropi', 'distributions', 'Distributions and entropy'),
    ],
  },
  {
    no: 2, slug: 'arama', slugEn: 'search', ad: 'Arama ile çözmek', adEn: 'Solving by search',
    konular: [
      k('ajan', 'Ajan ve ortam', 'agents', 'Agents and environments'), k('arama-problemi', 'Problemi arama olarak kurmak', 'search-problems', 'Framing a problem as search'), k('bfs', 'BFS', 'bfs', 'BFS'), k('dfs', 'DFS', 'dfs', 'DFS'),
      k('uniform-cost', 'Uniform cost search', 'uniform-cost-search', 'Uniform cost search'), k('sezgisel', 'Sezgisel fonksiyon', 'heuristics', 'Heuristic functions'), k('a-yildiz', 'A*', 'a-star', 'A*'),
      k('minimax', 'Minimax', 'minimax', 'Minimax'), k('alfa-beta', 'Alfa-beta budama', 'alpha-beta', 'Alpha-beta pruning'), k('kisit-saglama', 'Kısıt sağlama', 'constraint-satisfaction', 'Constraint satisfaction'),
    ],
  },
  {
    no: 3, slug: 'ornekten-ogrenmek', slugEn: 'learning', ad: 'Örnekten öğrenmek', adEn: 'Learning from examples',
    konular: [
      k('kural-ve-ogrenme', 'Kural yazmak ve örnekten öğrenmek', 'rules-and-learning', 'Writing rules and learning from examples'), k('veri', 'Veri, özellik ve etiket', 'data', 'Data, features and labels'),
      k('dogrusal-regresyon', 'Doğrusal regresyon', 'linear-regression', 'Linear regression'), k('kayip-fonksiyonu', 'Kayıp fonksiyonu', 'loss-function', 'Loss function'),
      k('en-kucuk-kareler', 'En küçük kareler', 'least-squares', 'Least squares'), k('gradyan-inisi', 'Gradyan inişi', 'gradient-descent', 'Gradient descent'), k('ogrenme-orani', 'Öğrenme oranı', 'learning-rate', 'Learning rate'),
      k('cok-degiskenli-regresyon', 'Çok değişkenli regresyon', 'multiple-regression', 'Multiple regression'), k('egitim-test', 'Eğitim, doğrulama ve test', 'train-test', 'Training, validation and test'),
      k('asiri-ogrenme', 'Aşırı ve eksik öğrenme', 'overfitting', 'Overfitting and underfitting'), k('regresyon-olcutleri', 'Regresyon ölçütleri', 'regression-metrics', 'Regression metrics'),
    ],
  },
  {
    no: 4, slug: 'siniflandirma', slugEn: 'classification', ad: 'Sınıflandırma', adEn: 'Classification',
    konular: [
      k('lojistik-regresyon', 'Lojistik regresyon', 'logistic-regression', 'Logistic regression'), k('ikili-capraz-entropi', 'İkili çapraz entropi', 'binary-cross-entropy', 'Binary cross-entropy'), k('knn', 'kNN', 'knn', 'kNN'),
      k('naive-bayes', 'Naive Bayes', 'naive-bayes', 'Naive Bayes'), k('karar-agaci', 'Karar ağacı', 'decision-tree', 'Decision tree'), k('topluluk', 'Topluluk yöntemleri', 'ensembles', 'Ensemble methods'),
      k('svm', 'SVM', 'svm', 'SVM'), k('kernel', 'Kernel hilesi', 'kernel-trick', 'Kernel trick'), k('karisiklik-matrisi', 'Karışıklık matrisi ve ölçütler', 'confusion-matrix', 'Confusion matrix and metrics'),
      k('roc', 'ROC eğrisi', 'roc', 'ROC curve'),
    ],
  },
  {
    no: 5, slug: 'sinir-agi', slugEn: 'neural-networks', ad: 'Sıfırdan sinir ağı', adEn: 'A neural network from scratch',
    konular: [
      k('noron', 'Nöron', 'neuron', 'Neuron'), k('aktivasyon', 'Aktivasyon fonksiyonları', 'activation', 'Activation functions'), k('perceptron', 'Perceptron öğrenme kuralı', 'perceptron', 'Perceptron learning rule'),
      k('xor', 'Tek doğrunun sınırı', 'xor', 'The limit of a single line'), k('gizli-katman', 'Gizli katman', 'hidden-layer', 'Hidden layer'), k('ileri-yayilim', 'İleri yayılım', 'forward-pass', 'Forward pass'),
      k('hesaplama-grafigi', 'Hesaplama grafiği', 'computational-graph', 'Computational graph'), k('geri-yayilim', 'Geri yayılım', 'backpropagation', 'Backpropagation'),
      k('softmax', 'Softmax ve çapraz entropi', 'softmax', 'Softmax and cross-entropy'), k('egitim-dongusu', 'Eğitim döngüsü', 'training-loop', 'Training loop'),
      k('rakam-tanima', 'Rakam tanıyan ağ', 'digit-recognition', 'A network that reads digits'), k('kendin-ciz', 'Kendin çiz', 'draw-a-digit', 'Draw it yourself'),
    ],
  },
  {
    no: 6, slug: 'optimizasyon', slugEn: 'optimization', ad: 'Doğadan ilham alan optimizasyon', adEn: 'Nature-inspired optimization',
    konular: [
      k('optimizasyon-arazisi', 'Optimizasyon arazisi', 'optimization-landscape', 'Optimization landscape'), k('tepe-tirmanma', 'Tepe tırmanma', 'hill-climbing', 'Hill climbing'),
      k('tavlama', 'Tavlama benzetimi', 'simulated-annealing', 'Simulated annealing'), k('genetik-algoritma', 'Genetik algoritma', 'genetic-algorithm', 'Genetic algorithm'), k('secim', 'Seçim yöntemleri', 'selection', 'Selection methods'),
      k('gezgin-satici', 'Gezgin satıcı', 'travelling-salesman', 'Travelling salesman'), k('ga-ile-ag', 'Ağı genetik algoritmayla eğitmek', 'neuroevolution', 'Training a network with a genetic algorithm'),
      k('parcacik-surusu', 'Parçacık sürüsü', 'particle-swarm', 'Particle swarm'), k('karinca-kolonisi', 'Karınca kolonisi', 'ant-colony', 'Ant colony'),
      k('ari-kolonisi', 'Yapay arı kolonisi', 'bee-colony', 'Artificial bee colony'), k('gri-kurt', 'Gri kurt', 'grey-wolf', 'Grey wolf'),
    ],
  },
  {
    no: 7, slug: 'etiketsiz', slugEn: 'unsupervised', ad: 'Etiketsiz öğrenmek', adEn: 'Learning without labels',
    konular: [
      k('etiketsiz-veri', 'Etiketsiz veri', 'unlabeled-data', 'Unlabeled data'), k('k-means', 'k-means', 'k-means', 'k-means'), k('k-secimi', "k'yı seçmek", 'choosing-k', 'Choosing k'),
      k('hiyerarsik', 'Hiyerarşik kümeleme', 'hierarchical-clustering', 'Hierarchical clustering'), k('dbscan', 'DBSCAN', 'dbscan', 'DBSCAN'), k('pca', 'PCA', 'pca', 'PCA'),
    ],
  },
  {
    no: 8, slug: 'derin-egitim', slugEn: 'deep-training', ad: 'Derin ağları eğitmek', adEn: 'Training deep networks',
    konular: [
      k('kaybolan-gradyan', 'Kaybolan ve patlayan gradyan', 'vanishing-gradients', 'Vanishing and exploding gradients'), k('baslangic-agirliklari', 'Başlangıç ağırlıkları', 'weight-initialization', 'Weight initialization'),
      k('momentum', 'Momentum', 'momentum', 'Momentum'), k('adam', 'RMSProp ve Adam', 'adam', 'RMSProp and Adam'), k('ogrenme-orani-plani', 'Öğrenme oranı planı', 'learning-rate-schedule', 'Learning rate schedule'),
      k('duzenlilestirme', 'L1 ve L2 düzenlileştirme', 'regularization', 'L1 and L2 regularization'), k('dropout', 'Dropout', 'dropout', 'Dropout'),
      k('batch-normalization', 'Batch normalization', 'batch-normalization', 'Batch normalization'), k('erken-durdurma', 'Erken durdurma', 'early-stopping', 'Early stopping'),
    ],
  },
  {
    no: 9, slug: 'goruntu-isleme', slugEn: 'image-processing', ad: 'Görüntü işleme', adEn: 'Image processing',
    konular: [
      k('dijital-goruntu', 'Dijital görüntü', 'digital-image', 'Digital image'), k('ornekleme', 'Örnekleme ve niceleme', 'sampling-quantization', 'Sampling and quantization'), k('renk-uzaylari', 'Renk uzayları', 'color-spaces', 'Color spaces'),
      k('geometrik-donusum', 'Geometrik dönüşümler', 'geometric-transforms', 'Geometric transformations'), k('nokta-islemleri', 'Nokta işlemleri', 'point-operations', 'Point operations'),
      k('histogram', 'Histogram ve eşitleme', 'histogram', 'Histogram and equalization'), k('evrisim', 'Evrişim', 'convolution', 'Convolution'), k('yumusatma', 'Yumuşatma filtreleri', 'smoothing', 'Smoothing filters'),
      k('kenar-bulma', 'Kenar bulma', 'edge-detection', 'Edge detection'), k('canny', 'Canny', 'canny', 'Canny'), k('fourier', 'Fourier dönüşümü', 'fourier', 'Fourier transform'),
      k('esikleme', 'Eşikleme ve Otsu', 'thresholding', 'Thresholding and Otsu'), k('morfoloji', 'Morfoloji', 'morphology', 'Morphology'), k('segmentasyon', 'Bölge tabanlı segmentasyon', 'region-segmentation', 'Region-based segmentation'),
    ],
  },
  {
    no: 10, slug: 'evrisimli-aglar', slugEn: 'cnn', ad: 'Evrişimli ağlar', adEn: 'Convolutional networks',
    konular: [
      k('evrisim-katmani', 'Evrişim katmanı', 'convolutional-layer', 'Convolutional layer'), k('stride-padding', 'Stride ve padding', 'stride-padding', 'Stride and padding'), k('pooling', 'Pooling', 'pooling', 'Pooling'),
      k('kanallar', 'Kanallar', 'channels', 'Channels'), k('katmanlar-ne-gorur', 'Ağ katman katman ne görür', 'what-layers-see', 'What each layer sees'), k('lenet-alexnet', 'LeNet ve AlexNet', 'lenet-alexnet', 'LeNet and AlexNet'),
      k('vgg-inception', 'VGG ve Inception', 'vgg-inception', 'VGG and Inception'), k('resnet', 'ResNet', 'resnet', 'ResNet'), k('transfer-ogrenme', 'Transfer öğrenme', 'transfer-learning', 'Transfer learning'),
      k('veri-artirma', 'Veri artırma', 'data-augmentation', 'Data augmentation'),
    ],
  },
  {
    no: 11, slug: 'bilgisayarli-goru', slugEn: 'computer-vision', ad: 'Bilgisayarlı görü', adEn: 'Computer vision',
    konular: [
      k('arka-plan-cikarma', 'Arka plan çıkarma', 'background-subtraction', 'Background subtraction'), k('hog', 'HOG ile klasik tanıma', 'hog', 'Classic recognition with HOG'), k('iou', 'Sınırlayıcı kutu ve IoU', 'iou', 'Bounding boxes and IoU'),
      k('nms', 'Non-maximum suppression', 'nms', 'Non-maximum suppression'), k('iki-asamali-tespit', 'İki aşamalı tespit', 'two-stage-detection', 'Two-stage detection'),
      k('tek-asamali-tespit', 'Tek aşamalı tespit', 'one-stage-detection', 'One-stage detection'), k('anlamsal-segmentasyon', 'Anlamsal segmentasyon', 'semantic-segmentation', 'Semantic segmentation'),
      k('nesne-takibi', 'Nesne takibi', 'object-tracking', 'Object tracking'),
    ],
  },
  {
    no: 12, slug: 'diziler', slugEn: 'sequences', ad: 'Diziler', adEn: 'Sequences',
    konular: [
      k('dizi-verisi', 'Dizi verisi', 'sequence-data', 'Sequence data'), k('tokenizasyon', 'Tokenizasyon', 'tokenization', 'Tokenization'), k('kelime-gommeleri', 'Kelime gömmeleri', 'word-embeddings', 'Word embeddings'),
      k('rnn', 'RNN', 'rnn', 'RNN'), k('zamanda-geri-yayilim', 'Zamanda geri yayılım', 'backprop-through-time', 'Backpropagation through time'), k('lstm-gru', 'LSTM ve GRU', 'lstm-gru', 'LSTM and GRU'),
      k('kodlayici-cozucu', 'Kodlayıcı ve çözücü', 'encoder-decoder', 'Encoder and decoder'), k('dikkat', 'Dikkat mekanizması', 'attention', 'Attention mechanism'), k('self-attention', 'Self-attention', 'self-attention', 'Self-attention'),
      k('transformer', 'Transformer bloğu', 'transformer', 'Transformer block'), k('dil-modeli', 'Dil modeli metni nasıl üretir', 'language-model', 'How a language model writes text'),
    ],
  },
  {
    no: 13, slug: 'uretici-modeller', slugEn: 'generative-models', ad: 'Üretici modeller', adEn: 'Generative models',
    konular: [
      k('autoencoder', 'Autoencoder', 'autoencoder', 'Autoencoder'), k('gurultu-giderici', 'Gürültü giderici autoencoder', 'denoising-autoencoder', 'Denoising autoencoder'),
      k('vae', 'Varyasyonel autoencoder', 'vae', 'Variational autoencoder'), k('rbm', 'Kısıtlı Boltzmann makinesi', 'rbm', 'Restricted Boltzmann machine'), k('dbn', 'Derin inanç ağları', 'dbn', 'Deep belief networks'),
      k('gan', 'GAN', 'gan', 'GAN'), k('gan-sorunlari', 'GAN eğitim sorunları', 'gan-training-problems', 'GAN training problems'),
    ],
  },
  {
    no: 14, slug: 'prompt', slugEn: 'prompting', ad: 'Prompt mühendisliği', adEn: 'Prompt engineering',
    konular: [
      k('sohbet-sablonu', 'Sohbet şablonu', 'chat-template', 'Chat template'), k('acik-talimat', 'Açık talimat', 'clear-instructions', 'Clear instructions'),
      k('baglam-vermek', 'Bağlam vermek', 'giving-context', 'Giving context'), k('sistem-promptu', 'Rol ve sistem promptu', 'system-prompt', 'Roles and the system prompt'),
      k('ornekle-anlatmak', 'Örneklerle anlatmak', 'few-shot', 'Few-shot prompting'), k('cikti-bicimi', 'Çıktı biçimi', 'output-format', 'Output format'),
      k('adim-adim', 'Adım adım düşünme', 'chain-of-thought', 'Chain of thought'), k('prompt-zinciri', 'Görevi bölmek', 'prompt-chaining', 'Prompt chaining'),
      k('ornekleme', 'Aynı prompt, farklı cevap', 'sampling', 'Same prompt, different answers'), k('halusinasyon', 'Halüsinasyonu azaltmak', 'hallucination', 'Reducing hallucination'),
      k('prompt-injection', 'Prompt injection', 'prompt-injection', 'Prompt injection'), k('prompt-olcmek', 'Promptu ölçmek', 'prompt-evaluation', 'Evaluating prompts'),
    ],
  },
  {
    no: 15, slug: 'yapay-zeka-araclari', slugEn: 'ai-tools', ad: 'Yapay zeka araçlarıyla çalışmak', adEn: 'Working with AI tools',
    konular: [
      k('sohbet-asistani', 'Sohbet asistanı neyden oluşur', 'chat-assistant', 'What a chat assistant is made of'), k('baglam-penceresi', 'Bağlam penceresi', 'context-window', 'Context window'),
      k('belgeyle-calismak', 'Belgeyle çalışmak ve RAG', 'rag', 'Working with documents and RAG'), k('bellek', 'Projeler, talimatlar ve bellek', 'memory', 'Projects, instructions and memory'),
      k('arac-kullanimi', 'Araç kullanımı', 'tool-use', 'Tool use'), k('ajanlar', 'Ajanlar', 'agents', 'Agents'),
      k('kod-asistanlari', 'Kod asistanları', 'coding-assistants', 'Coding assistants'), k('gorsel-ve-ses', 'Görsel ve ses girdisi', 'images-and-audio', 'Image and audio input'),
      k('ciktiyi-dogrulamak', 'Çıktıyı doğrulamak', 'verifying-output', 'Verifying output'), k('gizlilik', 'Gizlilik ve güvenlik', 'privacy', 'Privacy and security'),
      k('api', 'API ile kendi uygulaman', 'api', 'Your own app with the API'),
    ],
  },
];

export const TOPLAM_KONU = UNITELER.reduce((t, u) => t + u.konular.length, 0);

// "unite/konu" adresinden konunun kaydı, ünitesi ve levha numarası.
export function konuBul(yol: string): { unite: Unite; konu: KonuKaydi; levha: number; sira: number } | null {
  const [uniteSlug, konuSlug] = yol.split('/');
  let levha = 0;
  for (const u of UNITELER) {
    for (let i = 0; i < u.konular.length; i++) {
      levha++;
      const konu = u.konular[i];
      if (konu && u.slug === uniteSlug && konu.slug === konuSlug) return { unite: u, konu, levha, sira: i + 1 };
    }
  }
  return null;
}

// Yoldaki bütün konular sırayla, "unite/konu" adresleriyle.
export const YOL: readonly string[] = UNITELER.flatMap((u) => u.konular.map((c) => `${u.slug}/${c.slug}`));

export type Dil = 'tr' | 'en';

// Bir konunun sitedeki adresi: Türkçe sayfalar kökte, İngilizceler /en altında ve İngilizce adreslerle.
export function konuAdresi(yol: string, dil: Dil): string | null {
  const b = konuBul(yol);
  if (!b) return null;
  return dil === 'tr' ? `/${b.unite.slug}/${b.konu.slug}` : `/en/${b.unite.slugEn}/${b.konu.slugEn}`;
}

export function konuAdi(yol: string, dil: Dil): string | null {
  const b = konuBul(yol);
  return b ? (dil === 'tr' ? b.konu.ad : b.konu.adEn) : null;
}
