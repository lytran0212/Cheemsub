# Hướng dẫn sử dụng cột Audio trong Cheemsubs

## Tổng quan
Cột Audio là một cột đặc biệt trong bảng từ vựng Cheemsubs, được thiết kế để lưu trữ timestamp và URL video. Thay vì hiển thị text thông thường, cột này hiển thị 2 nút chức năng:

1. **Nút timestamp** (💾/▶️): Ghi lại hoặc phát timestamp
2. **Nút screenshot** (🎬/🖼️): Chụp hoặc xem ảnh màn hình

## Import Excel với cột Audio 

### Các định dạng hỗ trợ khi import:

1. **Timestamp + URL (dấu +):**
   ```
   10.5:15.2 + https://youtube.com/watch?v=abc123
   ```

2. **Timestamp + URL (dấu phẩy):**
   ```
   25.0:30.5, https://youtube.com/watch?v=def456
   ```

3. **Chỉ timestamp (sử dụng URL hiện tại):**
   ```
   45.2:50.8
   ```

### Ví dụ file CSV mẫu:
```csv
Vocabulary,Definition,Audio,Context
Hello,Xin chào,10.5:15.2 + https://youtube.com/watch?v=abc123,Basic greeting
Goodbye,Tạm biệt,25.0-30.5,Farewell expression
Thank you,Cảm ơn,45.2:50.8,Polite expression
```

## Export Excel từ cột Audio

Khi xuất Excel, cột Audio sẽ được xuất ở định dạng:
```
start:end + url
```

Ví dụ:
```
10.5:15.2 + https://youtube.com/watch?v=abc123
```

## Cách hoạt động trong bảng

### Nút Timestamp (trái):
- **💾 Xám**: Chưa có dữ liệu timestamp, không thể lưu
- **💾 Xanh lá**: Có loop đang hoạt động, có thể lưu timestamp
- **▶️ Xanh dương**: Đã có timestamp từ video hiện tại, có thể phát
- **▶️ Cam**: Đã có timestamp từ video khác

### Nút Screenshot (phải):
- **🎬 Tím**: Chưa có ảnh, có thể chụp màn hình
- **🖼️ Xám**: Đã có ảnh, có thể xem

## Tính năng đã cải tiến

### Import Excel:
✅ Nhận diện cột "Audio" tự động  
✅ Xử lý nhiều định dạng timestamp + URL  
✅ Lưu trữ timestamp vào IndexedDB để phát được  
✅ Hiển thị thông tin timestamp trong cell  

### Export Excel:
✅ Xuất timestamp + URL ở định dạng chuẩn  
✅ Tương thích với việc import lại  

### Giao diện:
✅ 2 nút chức năng trong mỗi cell Audio  
✅ Màu sắc trực quan cho từng trạng thái  
✅ Tương tác mượt mà với video player  

## Lưu ý sử dụng

1. **Định dạng timestamp**: Sử dụng dấu `:` hoặc `-` để phân cách start và end time
2. **URL video**: Có thể bỏ trống nếu muốn sử dụng URL hiện tại
3. **Import thay thế**: Import Excel sẽ thay thế toàn bộ cấu trúc bảng hiện tại
4. **Tương thích**: Timestamp từ Excel import có thể phát được ngay nếu cùng video

## Ví dụ quy trình hoàn chỉnh

1. Tạo file CSV với cột Audio chứa timestamp
2. Import vào Cheemsubs → Cột Audio hiển thị 2 nút
3. Click nút ▶️ để phát timestamp đã import
4. Thêm từ vựng mới, dùng nút 💾 để lưu timestamp mới
5. Export Excel → File chứa đầy đủ timestamp + URL để import lại sau