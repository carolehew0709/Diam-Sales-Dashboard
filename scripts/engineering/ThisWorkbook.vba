Option Explicit
Private Const Mark As String = "DIAM_ARCHIVE_V1"
Private Const Finished As String = "已完成"
Private Const FirstRow As Long = 4
Private Const LastRow As Long = 1040

Private Function Mate(ByVal sh As Worksheet) As Worksheet
    Dim t As Worksheet
    If sh.Range("W3").Value2 <> Mark Then Exit Function
    For Each t In Me.Worksheets
        If t.Name <> sh.Name Then
            If t.Range("W3").Value2 = Mark Then Set Mate = t: Exit Function
        End If
    Next t
End Function

Private Function LastUsed(ByVal sh As Worksheet) As Long
    Dim c As Variant, n As Long
    LastUsed = 3
    For Each c In Array(1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 15, 18, 19, 23)
        n = sh.Cells(sh.Rows.Count, c).End(xlUp).Row
        If n > LastUsed Then LastUsed = n
    Next c
End Function

Private Function FreshId(ByVal sh As Worksheet, ByVal dst As Worksheet, ByVal r As Long) As String
    Dim n As Long, tag As String
    Do
        tag = "R" & Format$(Now, "yyyymmddhhnnss") & "-" & CStr(r) & "-" & CStr(n)
        n = n + 1
    Loop Until Application.CountIf(sh.Columns(23), tag) + Application.CountIf(dst.Columns(23), tag) = 0
    FreshId = tag
End Function

Private Sub LockSheet(ByVal sh As Worksheet)
    sh.Protect DrawingObjects:=False, Contents:=True, Scenarios:=True, AllowFiltering:=True, AllowFormattingRows:=True, AllowFormattingColumns:=True
End Sub

Private Sub Wipe(ByVal sh As Worksheet, ByVal r As Long)
    Dim field As Variant
    For Each field In Array("A:H", "J:M", "O:O", "R:S", "W:Z")
        Intersect(sh.Rows(r), sh.Columns(CStr(field))).ClearContents
    Next field
End Sub

Private Function PriorStage(ByVal sh As Worksheet, ByVal r As Long) As String
    PriorStage = CStr(sh.Cells(r, 24).Value2)
    If PriorStage = "" Or PriorStage = Finished Then PriorStage = "新增/未开始"
End Function

Private Sub Transfer(ByVal sh As Worksheet, ByVal dst As Worksheet, ByVal r As Long, ByVal toDone As Boolean, ByVal stamp As Boolean)
    Dim last As Long, dest As Long, tag As String, item As String, c As Long, pic As Shape
    Dim copied As Boolean, moving As Boolean, msg As String, stage As String
    On Error GoTo Failed
    stage = Trim$(CStr(sh.Cells(r, 13).Value2))
    item = Trim$(CStr(sh.Cells(r, 1).Value2))
    If item = "" Then Err.Raise vbObjectError + 101, , "请先填写项目编号。"
    If Not toDone And stage = "" Then Err.Raise vbObjectError + 102, , "请选择恢复后的工程状态。"
    dest = LastUsed(dst) + 1
    last = LastUsed(sh)
    If dest > LastRow Or last > LastRow Then Err.Raise vbObjectError + 103, , "表内已超出可用范围，请先扩展模板。"
    tag = CStr(sh.Cells(r, 23).Value2)
    If tag = "" Then tag = FreshId(sh, dst, r): sh.Cells(r, 23).Value2 = tag
    If Application.CountIf(sh.Columns(23), tag) <> 1 Or Application.CountIf(dst.Columns(23), tag) <> 0 Then Err.Raise vbObjectError + 104, , "记录标识重复，请核对。"
    For Each pic In sh.Shapes
        If pic.Type = msoPicture Or pic.Type = msoLinkedPicture Then
            If pic.BottomRightCell.Row >= r And pic.TopLeftCell.Row <= last Then Err.Raise vbObjectError + 105, , "请先将浮动照片放入对应单元格，再更改状态。"
        End If
    Next pic
    If sh.FilterMode Then sh.ShowAllData
    If dst.FilterMode Then dst.ShowAllData
    sh.Cells(r, 1).Resize(1, 26).Copy Destination:=dst.Cells(dest, 1)
    copied = True
    If CStr(dst.Cells(dest, 23).Value2) <> tag Or Trim$(CStr(dst.Cells(dest, 1).Value2)) <> item Then Err.Raise vbObjectError + 106, , "复制校验未通过。"
    For c = 4 To 6
        If Application.CountA(sh.Cells(r, c)) <> Application.CountA(dst.Cells(dest, c)) Then Err.Raise vbObjectError + 107, , "照片复制校验未通过。"
    Next c
    With dst
        .Cells(dest, 15).Locked = toDone
        .Cells(dest, 13).Interior.Color = IIf(toDone, RGB(220, 243, 231), RGB(255, 243, 202))
        If toDone Then
            .Cells(dest, 13).Value2 = Finished
            .Cells(dest, 25).Value2 = sh.Cells(r, 15).Value2
            .Cells(dest, 15).Value2 = Finished
            If Len(CStr(.Cells(dest, 18).Value2)) = 0 And stamp Then
                .Cells(dest, 18).Value = Date
                .Cells(dest, 26).Value2 = .Cells(dest, 18).Value2
            End If
        Else
            .Cells(dest, 13).Value2 = stage
            .Cells(dest, 24).Value2 = stage
            .Cells(dest, 15).Value2 = sh.Cells(r, 25).Value2
            .Cells(dest, 25).ClearContents
            If .Cells(dest, 26).Value2 <> "" And .Cells(dest, 26).Value2 = .Cells(dest, 18).Value2 Then .Cells(dest, 18).ClearContents
            .Cells(dest, 26).ClearContents
        End If
    End With
    If r < last Then sh.Cells(r + 1, 1).Resize(last - r, 26).Copy Destination:=sh.Cells(r, 1)
    moving = True
    Wipe sh, last
    Exit Sub
Failed:
    msg = Err.Description
    On Error Resume Next
    If Not moving Then
        If copied Then Wipe dst, dest
        If toDone Then
            sh.Cells(r, 13).Value2 = sh.Cells(r, 24).Value2
        Else
            sh.Cells(r, 13).Value2 = Finished
        End If
    End If
    On Error GoTo 0
    Err.Raise vbObjectError + 120, , "第 " & CStr(r) & " 行操作未完成。" & msg
End Sub

Private Sub ArchiveRoute(ByVal sh As Worksheet, ByVal changed As Range, ByVal stamp As Boolean)
    Dim dst As Worksheet, bits As Range, cell As Range, affected(4 To 1040) As Boolean
    Dim r As Long, stage As String, toDone As Boolean, msg As String, screen As Boolean, evt As Boolean
    Dim oldCalc As XlCalculation
    Set bits = Intersect(changed, sh.Range("A4:A1040,M4:M1040"))
    If bits Is Nothing Then Exit Sub
    Set dst = Mate(sh)
    If dst Is Nothing Then MsgBox "缺少配套明细表，无法归档。", vbExclamation: Exit Sub
    For Each cell In bits.Cells
        affected(cell.Row) = True
    Next cell
    evt = Application.EnableEvents
    screen = Application.ScreenUpdating
    oldCalc = Application.Calculation
    On Error GoTo Failed
    Application.EnableEvents = False
    Application.ScreenUpdating = False
    Application.Calculation = xlCalculationManual
    sh.Unprotect
    dst.Unprotect
    toDone = dst.Name = Finished
    For r = LastRow To FirstRow Step -1
        If affected(r) Then
            stage = Trim$(CStr(sh.Cells(r, 13).Value2))
            If toDone And sh.Cells(r, 1).Value2 <> "" And sh.Cells(r, 23).Value2 = "" Then sh.Cells(r, 23).Value2 = FreshId(sh, dst, r)
            If toDone And stage = Finished Then
                Transfer sh, dst, r, True, stamp
            ElseIf Not toDone And stage <> Finished And sh.Cells(r, 1).Value2 <> "" Then
                Transfer sh, dst, r, False, False
            ElseIf toDone Then
                sh.Cells(r, 24).Value2 = stage
            End If
        End If
    Next r
Clean:
    On Error Resume Next
    LockSheet sh
    LockSheet dst
    Application.CutCopyMode = False
    Application.Calculation = oldCalc
    If oldCalc = xlCalculationManual Then Me.Worksheets(2).Calculate: Me.Worksheets(Finished).Calculate: Me.Worksheets("全量统计源").Calculate: Me.Worksheets("看板数据源").Calculate: Me.Worksheets(1).Calculate: Me.Worksheets(3).Calculate
    Application.ScreenUpdating = screen
    Application.EnableEvents = evt
    If Len(msg) Then MsgBox msg, vbExclamation, "工程项目归档"
    Exit Sub
Failed:
    msg = Err.Description
    Resume Clean
End Sub

Private Sub Workbook_SheetChange(ByVal Sh As Object, ByVal Target As Range)
    If Not TypeOf Sh Is Worksheet Then Exit Sub
    If Sh.Range("W3").Value2 <> Mark Then Exit Sub
    If Not Intersect(Target, Sh.Range("M4:M1040")) Is Nothing Then
        ArchiveRoute Sh, Target, True
    ElseIf Sh.Name <> Finished And Not Intersect(Target, Sh.Range("A4:A1040")) Is Nothing Then
        ArchiveRoute Sh, Target, False
    End If
End Sub

Private Sub Workbook_SheetBeforeDoubleClick(ByVal Sh As Object, ByVal Target As Range, Cancel As Boolean)
    If Not TypeOf Sh Is Worksheet Then Exit Sub
    If Sh.Range("W3").Value2 <> Mark Then Exit Sub
    If Target.Row = 1 Then
        Cancel = True
        ArchiveRoute Sh, Sh.Range("M4:M1040"), False
    ElseIf Sh.Name = Finished And Target.Column = 13 And Target.Row >= FirstRow And Target.Row <= LastRow Then
        If Sh.Cells(Target.Row, 1).Value2 = "" Then Exit Sub
        Cancel = True
        Sh.Cells(Target.Row, 13).Value2 = PriorStage(Sh, Target.Row)
    End If
End Sub
