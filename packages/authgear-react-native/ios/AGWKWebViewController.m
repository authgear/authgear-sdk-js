#import "AGWKWebViewController.h"
#import "AGWKWebViewBridge.h"

NSErrorDomain const AGWKWebViewControllerErrorDomain = @"AGWKWebViewController";
NSInteger const AGWKWebViewControllerErrorCodeCanceledLogin = 1;

@interface AGWKWebViewController ()

@property (nonatomic, copy) NSURL* url;
@property (nonatomic, copy) NSURL* redirectURI;
@property (nonatomic, copy) AGWKWebViewControllerCompletionHandler completionHandler;
@property (nonatomic) WKWebView *webView;
@property (nonatomic, copy) NSURL* result;
@property (nonatomic) BOOL isInspectable;
// AGWKWebViewBridge on iOS 16+. id so that this class still builds for older iOS versions.
@property (nonatomic, strong) id bridge;

@end

@implementation AGWKWebViewController

- (instancetype)initWithURL:(NSURL *)url redirectURI:(NSURL *)redirectURI isInspectable:(BOOL)isInspectable bridgeAllowedOrigins:(NSArray<NSURL *> *)bridgeAllowedOrigins completionHandler:(void (^)(NSURL *url, NSError *error))completionHandler
{
    self = [super initWithNibName:nil bundle:nil];
    self.url = url;
    self.redirectURI = redirectURI;
    self.completionHandler = completionHandler;
    self.isInspectable = isInspectable;

    WKWebViewConfiguration *configuration = [[WKWebViewConfiguration alloc] init];

    // Inject `user-select: none` style
    NSString *disableUserSelectScript =
        @"document.documentElement.style.webkitUserSelect = 'none';"
        "document.documentElement.style.userSelect = 'none';";
    WKUserScript *userScript = [[WKUserScript alloc] initWithSource:disableUserSelectScript injectionTime:WKUserScriptInjectionTimeAtDocumentEnd forMainFrameOnly:NO];
    [configuration.userContentController addUserScript:userScript];

    // Provide the AuthUI bridge to pages of the endpoint's origin, and the origins the app allows.
    // The page world is required because AuthUI's scripts run in it.
    if (@available(iOS 16.0, *)) {
        // url is nil if the string from JavaScript is not a valid URL. Then the endpoint's origin is not allowed.
        NSMutableArray<NSURL *> *allowedOrigins = [NSMutableArray array];
        if (url != nil) {
            [allowedOrigins addObject:url];
        }
        for (NSURL *origin in bridgeAllowedOrigins) {
            if ([AGWKWebViewBridgeMessages isBridgeAllowedOrigin:origin]) {
                [allowedOrigins addObject:origin];
            }
        }
        AGWKWebViewBridge *bridge = [[AGWKWebViewBridge alloc] initWithAllowedOrigins:allowedOrigins];
        // Weak, so that the bridge, which the user content controller holds, does not hold this view controller.
        __weak typeof(self) weakSelf = self;
        bridge.presentationAnchorProvider = ^ASPresentationAnchor _Nullable {
            return weakSelf.view.window;
        };
        [configuration.userContentController addScriptMessageHandlerWithReply:bridge
                                                                 contentWorld:[WKContentWorld pageWorld]
                                                                         name:AGWKWebViewBridgeName];
        self.bridge = bridge;
    }

    self.webView = [[WKWebView alloc] initWithFrame:CGRectZero configuration:configuration];
    self.webView.translatesAutoresizingMaskIntoConstraints = false;
    self.webView.allowsBackForwardNavigationGestures = YES;
    self.webView.navigationDelegate = self;

    if (@available(iOS 16.4, *)) {
        self.webView.inspectable = isInspectable;
    } else {
        // inspectable is not available under ios 16.4
        // The webview is always inspectable
    }

    return self;
}

- (void)viewDidLoad
{
    [super viewDidLoad];

    // Configure layout
    [self.view addSubview: self.webView];
    if (@available(iOS 11.0, *)) {
        // Start the web view below the navigation bar. Under a transparent bar,
        // sticky and fixed headers of the page would sit behind the bar buttons.
        [self.webView.topAnchor constraintEqualToAnchor:self.view.safeAreaLayoutGuide.topAnchor].active = YES;
        [self.webView.leadingAnchor constraintEqualToAnchor:self.view.safeAreaLayoutGuide.leadingAnchor].active = YES;
        [self.webView.trailingAnchor constraintEqualToAnchor:self.view.safeAreaLayoutGuide.trailingAnchor].active = YES;
            // Extend the web view to the bottom edge of the screen.
        [self.webView.bottomAnchor constraintEqualToAnchor:self.view.bottomAnchor].active = YES;
    }

    // Configure the bounce behavior
    self.webView.scrollView.bounces = NO;
    self.webView.scrollView.alwaysBounceVertical = NO;
    self.webView.scrollView.alwaysBounceHorizontal = NO;

    // The navigation bar is transparent, so this shows behind it.
    if (self.navigationBarBackgroundColor != nil) {
        self.view.backgroundColor = self.navigationBarBackgroundColor;
    } else if (@available(iOS 13.0, *)) {
        self.view.backgroundColor = [UIColor systemBackgroundColor];
    } else {
        self.view.backgroundColor = [UIColor whiteColor];
    }

    // Configure navigation bar appearance
    if (@available(iOS 13.0, *)) {
        UINavigationBarAppearance *appearance = [[UINavigationBarAppearance alloc] init];
        [appearance configureWithTransparentBackground];
        if (self.navigationBarBackgroundColor != nil) {
            appearance.backgroundColor = self.navigationBarBackgroundColor;
        }
        self.navigationItem.standardAppearance = appearance;
        self.navigationItem.compactAppearance = appearance;
        self.navigationItem.scrollEdgeAppearance = appearance;
        if (@available(iOS 15.0, *)) {
            self.navigationItem.compactScrollEdgeAppearance = appearance;
        }
    }

    // Configure back button
    self.navigationItem.hidesBackButton = YES;
    UIBarButtonItem *backButton;
    if (@available(iOS 13.0, *)) {
        UIImage *backButtonImage = [UIImage systemImageNamed:@"chevron.backward"];
        backButton = [[UIBarButtonItem alloc] initWithImage:backButtonImage style:UIBarButtonItemStylePlain target:self action:@selector(onTapBackButton)];
    } else {
        backButton = [[UIBarButtonItem alloc] initWithTitle:@"<" style:UIBarButtonItemStylePlain target:self action:@selector(onTapBackButton)];
    }
    if (self.navigationBarButtonTintColor != nil) {
        backButton.tintColor = self.navigationBarButtonTintColor;
    }
    self.navigationItem.leftBarButtonItem = backButton;

    // Configure close button
    UIBarButtonItem *closeButton;
    if (@available(iOS 13.0, *)) {
        UIImage *closeButtonImage = [UIImage systemImageNamed:@"xmark"];
        closeButton = [[UIBarButtonItem alloc] initWithImage:closeButtonImage style:UIBarButtonItemStylePlain target:self action:@selector(onTapCloseButton)];
    } else {
        closeButton = [[UIBarButtonItem alloc] initWithTitle:@"X" style:UIBarButtonItemStylePlain target:self action:@selector(onTapCloseButton)];
    }
    if (self.navigationBarButtonTintColor != nil) {
        closeButton.tintColor = self.navigationBarButtonTintColor;
    }
    self.navigationItem.rightBarButtonItem = closeButton;

    // Load URL
    NSURLRequest *request = [[NSURLRequest alloc] initWithURL:self.url];
    [self.webView loadRequest: request];
}

- (void)viewDidDisappear:(BOOL)animated
{
    [super viewDidDisappear:animated];

    // A passkey request must not stay pending after the web view is gone.
    [self invalidateBridge];

    // We only call completion handler here because
    // The view controller could be swiped to dismiss.
    // viewDidDisappear is the most rebust way to detect whether the view controller is dismissed.
    if (self.completionHandler != nil) {
        if (self.result != nil) {
            self.completionHandler(self.result, nil);
        } else {
            self.completionHandler(nil, [[NSError alloc] initWithDomain:AGWKWebViewControllerErrorDomain code:AGWKWebViewControllerErrorCodeCanceledLogin userInfo:nil]);
        }
    }
    self.completionHandler = nil;
}

- (void)onTapBackButton
{
    if (self.webView.canGoBack) {
        [self.webView goBack];
    } else {
        [self cancel];
    }
}

- (void)onTapCloseButton
{
    [self cancel];
}

- (void)invalidateBridge
{
    if (@available(iOS 16.0, *)) {
        [(AGWKWebViewBridge *)self.bridge invalidate];
    }
}

- (void)webView:(WKWebView *)webView didStartProvisionalNavigation:(WKNavigation *)navigation
{
    // The top-level page starts loading another page.
    // Pending bridge requests are cancelled, and their replies never reach the new page.
    [self invalidateBridge];
}

- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)navigationAction decisionHandler:(void (^)(WKNavigationActionPolicy))decisionHandler
{
    NSURL *navigationURL = navigationAction.request.URL;
    if (navigationURL != nil) {
        // Handle target="_blank" links
        if (navigationAction.targetFrame == nil) {
            if ([UIApplication.sharedApplication canOpenURL:navigationURL]) {
                [UIApplication.sharedApplication openURL:navigationURL options:@{} completionHandler:^(BOOL success) {
                    decisionHandler(WKNavigationActionPolicyCancel);
                }];
                return;
            }
        }
        // Handle redirect uri
        NSURLComponents *parts = [[NSURLComponents alloc] initWithURL:navigationURL resolvingAgainstBaseURL:NO];
        parts.query = nil;
        parts.fragment = nil;
        if ([parts.string isEqualToString:self.redirectURI.absoluteString]) {
            decisionHandler(WKNavigationActionPolicyCancel);
            self.result = navigationURL;
            [self dismissSelf];
            return;
        }
        if (self.wechatRedirectURI != nil) {
            if ([parts.string isEqualToString:self.wechatRedirectURI.absoluteString]) {
                decisionHandler(WKNavigationActionPolicyCancel);
                if (self.onWechatRedirectURINavigate != nil) {
                    self.onWechatRedirectURINavigate(navigationURL);
                }
                return;
            }
        }
    }

    if (@available(iOS 14.5, *)) {
        if (navigationAction.shouldPerformDownload) {
            decisionHandler(WKNavigationActionPolicyDownload);
            return;
        } else {
            decisionHandler(WKNavigationActionPolicyAllow);
            return;
        }
    } else {
        decisionHandler(WKNavigationActionPolicyAllow);
        return;
    }
}

- (void)cancel
{
    [self dismissSelf];
}

- (void)start
{
    UIWindow *presentationAnchor = [self.presentationContextProvider presentationAnchorForAGWKWebViewController:self];
    UINavigationController *navigationController = [[UINavigationController alloc] initWithRootViewController:self];
    // Use the configured modal presentation style.
    navigationController.modalPresentationStyle = self.modalPresentationStyle;
    [presentationAnchor.rootViewController presentViewController:navigationController animated:YES completion:nil];
}

- (void)dismissSelf
{
    [self.navigationController.presentingViewController dismissViewControllerAnimated:YES completion:nil];
}

@end
