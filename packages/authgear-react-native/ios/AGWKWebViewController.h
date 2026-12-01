#import <Foundation/Foundation.h>
#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>

extern NSErrorDomain const AGWKWebViewControllerErrorDomain;
extern NSInteger const AGWKWebViewControllerErrorCodeCanceledLogin;


typedef void(^AGWKWebViewControllerCompletionHandler)(NSURL *url, NSError *error);


@class AGWKWebViewController;


@protocol AGWKWebViewControllerPresentationContextProviding <NSObject>

- (UIWindow *)presentationAnchorForAGWKWebViewController:(AGWKWebViewController *)controller;

@end


@interface AGWKWebViewController : UIViewController <WKNavigationDelegate>

// bridgeAllowedOrigins are URLs whose origins may use authgearBridge besides the origin of url.
// Only https URLs, and http URLs with the host localhost, are used.
- (instancetype)initWithURL:(NSURL *)url redirectURI:(NSURL *)redirectURI isInspectable:(BOOL)isInspectable bridgeAllowedOrigins:(NSArray<NSURL *> *)bridgeAllowedOrigins completionHandler:(AGWKWebViewControllerCompletionHandler) completionHandler;

@property (nonatomic, weak) id<AGWKWebViewControllerPresentationContextProviding> presentationContextProvider;
@property (nonatomic, copy) UIColor *navigationBarBackgroundColor;
@property (nonatomic, copy) UIColor *navigationBarButtonTintColor;
@property (nonatomic, copy) NSURL *wechatRedirectURI;
@property (nonatomic, copy) void(^onWechatRedirectURINavigate)(NSURL *url);

- (void)cancel;
- (void)start;

@end
