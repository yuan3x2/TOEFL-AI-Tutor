import os
import tempfile
from flask import Flask, render_template, request, jsonify
from dotenv import load_dotenv
import google.generativeai as genai

# 載入環境變數
load_dotenv()

app = Flask(__name__)

# === 設定 Gemini API ===
GOOGLE_API_KEY = os.getenv('GOOGLE_API_KEY')

if GOOGLE_API_KEY:
    genai.configure(api_key=GOOGLE_API_KEY)
    
    # 【模型分流設定】
    # 1. Flash 模型：速度快、支援音訊 -> 用於口說和出題
    model_flash = genai.GenerativeModel('gemini-2.5-flash')
    
    # 2. Pro 模型：推理能力強、邏輯縝密 -> 用於寫作批改
    model_pro = genai.GenerativeModel('gemini-2.5-flash')
    
    print("✅ Gemini Models Initialized: Flash & Pro")
else:
    print("❌ 警告: 未偵測到 GOOGLE_API_KEY，請檢查 .env 檔案")

def get_sample(path):
    """
    輔助函式：讀取範文檔案內容
    如果檔案不存在，回傳空字串，避免程式報錯
    """
    try:
        # 假設檔案路徑是相對路徑
        file_path = os.path.join('sample', path)
        with open(file_path, 'r', encoding='utf-8') as f:
            return f.read()
    except FileNotFoundError:
        print(f"⚠️ 警告: 找不到範文檔案 {file_path}")
        return "(暫無範文)"
    except Exception as e:
        print(f"⚠️ 讀取範文失敗: {e}")
        return "(讀取失敗)"

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/generate_question', methods=['POST'])
def generate_question():
    """
    生成題目：使用 Flash 模型 (速度優先)
    """
    data = request.json
    mode = data.get('mode')
    
    try:
        # 根據模式設定 Prompt
        if mode == 'speaking':
            prompt = """
            你是一位托福考官。請隨機出 **一題** 托福口說「獨立題 (Independent Task 1)」。
            格式要求：只輸出題目英文原文，不要有任何中文或開場白。
            通常題目為一個對立觀點的選擇，請讓使用者選擇並說明理由。
            題目範本例如：
            Some people prefer to live in a small town. Others prefer to live in a big city. Which do you prefer and why?
            """
        else:
            prompt = """
            你是一位托福考官。請隨機出 **一題** 托福寫作「學術討論寫作 (Writing for an Academic Discussion)」題目。
            格式要求：只輸出題目英文原文，不要有任何中文或開場白。
            """

        # 使用 Flash 模型快速生成
        response = model_flash.generate_content(prompt)
        return jsonify({'question': response.text.strip()})
        
    except Exception as e:
        print(f"Error generating question: {e}")
        return jsonify({'question': "題目生成失敗，請稍後再試。"}), 500

@app.route('/api/submit_answer', methods=['POST'])
def submit_answer():
    feedback = ""
    
    try:
        # ==========================================
        # SCENARIO A: 口說評分
        # ==========================================
        if 'audio' in request.files:
            audio_file = request.files['audio']
            
            # 1. 讀取外部範文檔案內容 (String)
            speaking_sample_text = get_sample('speaking_answer.txt')

            with tempfile.NamedTemporaryFile(delete=False, suffix='.webm') as temp_audio:
                audio_file.save(temp_audio.name)
                temp_audio_path = temp_audio.name

            try:
                uploaded_file = genai.upload_file(temp_audio_path, mime_type="audio/webm")
                
                # 2. 將讀取到的範文變數 (speaking_sample_text) 放入 f-string 中
                prompt = f"""
                你是一位托福口說教練。使用者剛剛完成 Task 1 練習。
                請仔細聽這個錄音檔，並參考以下的高分範文來給予建議。
                
                請使用繁體中文 (Traditional Chinese) 依 Markdown 格式回覆：
                **1. 逐字稿 (Transcript):** (轉錄英文)
                **2. 評分 (Score 0-30):** (預估分數)
                **3. 優點 (Strengths):**
                **4. 改進建議 (Weaknesses & Advice):** (針對發音、語調、內容)
                **5. 範文對照學習:** (請比較使用者的回答與下方範文的差異，指出可以學習的句型或論點，若有使用範例佐證觀點為佳)

                ==========================
                **你可以參考高分範文的內容提供一些建議以及依照使用者的回答進行優化並呈現結果:**
                {speaking_sample_text}
                ==========================
                """
                
                print("使用 Flash 模型分析口說...")
                response = model_flash.generate_content([prompt, uploaded_file])
                feedback = response.text

            finally:
                if os.path.exists(temp_audio_path):
                    os.remove(temp_audio_path)

        # ==========================================
        # SCENARIO B: 寫作評分
        # ==========================================
        else:
            source_type = request.form.get('source_type')
            user_content = ""
            writing_saample_text = get_sample('writing_answer.txt')
            

            if source_type == 'file' and 'writing_file' in request.files:
                file = request.files['writing_file']
                user_content = file.read().decode('utf-8')
            else:
                user_content = request.form.get('text_content')

            if not user_content:
                 return jsonify({'feedback': "❌ 內容為空"}), 400

            prompt = f"""
            你是一位嚴格的托福寫作評分員。請批改這篇文章。
            
            文章內容：
            {user_content}
            
            ---
            請使用繁體中文 (Traditional Chinese) 依 Markdown 格式回覆：
            **1. 預估分數 (Score 0-30):**
            **2. 文法與詞彙修正 (Grammar & Vocabulary):** (具體列出錯誤與修正)
            **3. 內容與結構建議 (Content & Organization):**
            **4. 範文重寫 (Rewrite):** (重寫一段120字以內的高分示範)
            ==========================
            **【參考高分範文架構】:**
            {writing_saample_text}
            ==========================
            """
            
            # 【關鍵】使用 Pro 模型處理寫作 (文字推理能力較強)
            print("使用模型分析寫作...")
            response = model_pro.generate_content(prompt)
            feedback = response.text

        return jsonify({'feedback': feedback})

    except Exception as e:
        print(f"API Error: {e}")
        return jsonify({'feedback': f"❌ 發生錯誤: {str(e)}"}), 500

if __name__ == '__main__':
    app.run(debug=True)